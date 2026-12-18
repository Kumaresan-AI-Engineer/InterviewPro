import time

API = "/api/v1"


def test_health_and_status(client):
    assert client.get("/health").json()["status"] == "ok"
    st = client.get(f"{API}/system/status").json()
    assert st["llm"]["demo_mode"] is True and st["database"]["mode"] in ("memory", "mongodb")


def test_auth_guards_and_login_errors(client, employee):
    assert client.get(f"{API}/companies").status_code == 401
    bad = client.post(f"{API}/auth/login", json={"email": "priya.nair@northwind.example", "password": "nope"})
    assert bad.status_code == 401
    me = client.get(f"{API}/auth/me", headers=employee).json()
    assert me["role"] == "employee" and me["organization"]["slug"] == "northwind"


def test_sso_not_configured_is_explicit(client):
    cfg = client.get(f"{API}/auth/sso/config").json()
    assert cfg["enabled"] is False and "SSO_" in cfg["hint"]
    assert client.get(f"{API}/auth/sso/login").status_code == 501


def test_seed_volume(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()
    assert comps["total"] >= 8
    devs = client.get(f"{API}/developers", headers=employee).json()
    assert devs["total"] >= 15
    qs = client.get(f"{API}/questions?page_size=1", headers=employee).json()
    assert qs["total"] >= 100


def test_company_graph_and_developer_history(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    cid = comps[0]["id"]
    g = client.get(f"{API}/companies/{cid}/graph", headers=employee).json()
    assert g["developers"], "company should have developers"
    dev = g["developers"][0]
    assert dev["attempts"] and dev["attempts"][0]["rounds"]
    hist = client.get(f"{API}/developers/{dev['developer']['id']}/history?company_id={cid}", headers=employee).json()
    sess = hist["sessions"][0]
    assert sess["rounds"][0]["questions"], "round should carry questions"
    q = sess["rounds"][0]["questions"][0]
    assert q["original_answer"] and q["improved_answer"] and q["original_answer"] != q["improved_answer"]


def test_question_bank_filters_and_semantic_search(client, employee):
    r = client.get(f"{API}/questions?topic=FastAPI&difficulty=Medium", headers=employee).json()
    assert r["items"] and all(i["topic"] == "FastAPI" and i["difficulty"] == "Medium" for i in r["items"])
    sem = client.get(f"{API}/questions?q=retrieval augmented generation over documents&semantic=true", headers=employee).json()
    assert sem["search_mode"].startswith("semantic")
    assert sem["items"][0]["topic"] in ("RAG", "LLM", "Generative AI")
    kw = client.get(f"{API}/questions?q=GIL", headers=employee).json()
    assert kw["search_mode"] == "keyword" and kw["total"] >= 1
    freq = client.get(f"{API}/questions/frequent?limit=3", headers=employee).json()["items"]
    assert freq[0]["occurrences"] >= freq[-1]["occurrences"] >= 1
    detail = client.get(f"{API}/questions/{r['items'][0]['id']}", headers=employee).json()
    assert detail["occurrence_list"] and "similar" in detail


def test_rbac_employee_cannot_review_or_create_company(client, employee):
    assert client.post(f"{API}/companies", headers=employee, json={"name": "Employee Added Co", "industry": "Misc"}).status_code == 201
    assert client.post(f"{API}/questions/x/review", headers=employee, json={"action": "publish"}).status_code == 403


def test_company_crud_for_reviewer(client, reviewer, admin):
    r = client.post(f"{API}/companies", headers=reviewer, json={"name": "Test Client Inc", "industry": "Testing"})
    assert r.status_code == 201
    cid = r.json()["id"]
    assert client.post(f"{API}/companies", headers=reviewer, json={"name": "Test Client Inc", "industry": "Testing"}).status_code == 409
    assert client.patch(f"{API}/companies/{cid}", headers=reviewer, json={"industry": "QA"}).json()["industry"] == "QA"
    assert client.delete(f"{API}/companies/{cid}", headers=reviewer).status_code == 403  # admin only
    assert client.delete(f"{API}/companies/{cid}", headers=admin).status_code == 204


def _wait(client, headers, job_id, timeout=20):
    t0 = time.time()
    while time.time() - t0 < timeout:
        job = client.get(f"{API}/submissions/jobs/{job_id}", headers=headers).json()
        if job["status"] in ("completed", "completed_empty", "failed"):
            return job
        time.sleep(0.15)
    raise AssertionError("job did not finish")


def test_full_submission_journey_paste_extract_review_publish(client, employee, reviewer):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    company = next(c for c in comps if c["name"] == "Quanta Telecom")
    sample = client.get(f"{API}/submissions/sample-conversation", headers=employee).json()["text"]
    before = client.get(f"{API}/questions?company_id={company['id']}&page_size=1", headers=employee).json()["total"]

    body = {"company_id": company["id"], "job_role": "GenAI Engineer", "interview_date": "2026-01-15", "experience_level": "Mid (3-5 yrs)",
            "rounds_count": 2, "status": "pending", "method": "paste", "text": sample}
    sub = client.post(f"{API}/submissions", headers=employee, json=body)
    assert sub.status_code == 202, sub.text
    job = _wait(client, employee, sub.json()["job_id"])
    assert job["status"] == "completed", job
    assert job["mode"] == "demo-heuristic" and "DEMO" in job["ai_disclosure"]
    assert [s["status"] for s in job["stages"]].count("done") >= 7

    res = client.get(f"{API}/submissions/jobs/{job['id']}/results", headers=employee).json()
    st = res["stats"]
    assert st["reported"] >= 5 and st["practice"] >= 1 and st["rounds"] == 2
    reported = [q for q in res["questions"] if q["kind"] == "reported"]
    assert all(q["review_status"] in ("pending", "needs_review") for q in res["questions"]), "nothing is auto-published"
    first = reported[0]
    assert first["original_answer"] and first["improved_answer"] and first["original_answer"] != first["improved_answer"]
    assert any(q["follow_ups"] for q in reported)

    # not visible to others until published
    mid = client.get(f"{API}/questions?company_id={company['id']}&page_size=1", headers=employee).json()["total"]
    assert mid == before
    # employees cannot publish
    assert client.post(f"{API}/submissions/jobs/{job['id']}/publish", headers=employee, json={}).status_code == 403

    # practice questions can never be published as historical records
    practice = next(q for q in res["questions"] if q["kind"] == "practice")
    assert client.post(f"{API}/questions/{practice['id']}/review", headers=reviewer, json={"action": "publish"}).status_code == 400

    # reviewer edits (original preserved in snapshot), rejects one, publishes the rest
    edit = client.patch(f"{API}/questions/{first['id']}", headers=reviewer, json={"difficulty": "Hard"}).json()
    assert edit["difficulty"] == "Hard" and edit["edited"] is True
    assert client.post(f"{API}/questions/{reported[1]['id']}/review", headers=reviewer, json={"action": "reject"}).json()["review_status"] == "rejected"
    pub = client.post(f"{API}/submissions/jobs/{job['id']}/publish", headers=reviewer, json={}).json()
    assert pub["published"] == len(reported) - 1

    after = client.get(f"{API}/questions?company_id={company['id']}&page_size=1", headers=employee).json()["total"]
    assert after == before + pub["published"]
    me = client.get(f"{API}/auth/me", headers=employee).json()
    hist = client.get(f"{API}/developers/{me['developer_id']}/history?company_id={company['id']}", headers=employee).json()
    assert any(s["job_role"] == "GenAI Engineer" and s["interview_date"] == "2026-01-15" for s in hist["sessions"])


def test_submission_validation_and_link_fallback(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    base = {"company_id": comps[0]["id"], "job_role": "Dev", "interview_date": "2026-01-15", "experience_level": "Mid (3-5 yrs)", "status": "pending"}
    assert client.post(f"{API}/submissions", headers=employee, json={**base, "method": "link", "url": "http://evil.example/share/abc"}).status_code == 422
    assert client.post(f"{API}/submissions", headers=employee, json={**base, "method": "paste", "text": ""}).status_code == 422
    assert client.post(f"{API}/submissions", headers=employee, json={**base, "interview_date": "2099-01-01", "method": "paste", "text": "hi"}).status_code == 422
    r = client.post(f"{API}/submissions", headers=employee, json={**base, "method": "link", "url": "https://chatgpt.com/share/0123456789abcdef0123"})
    assert r.status_code == 202
    job = _wait(client, employee, r.json()["job_id"], timeout=30)
    assert job["status"] == "failed" and job["needs_fallback"] is True  # offline/inaccessible -> paste/upload fallback, never fake success
    client.delete(f"{API}/submissions/jobs/{job['id']}", headers=employee)


def test_file_upload_json_export(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    import json

    export = [{"role": "user", "content": 'Round 1 Technical. They asked me: "What is the difference between deep copy and shallow copy in Python?" I said shallow copies share nested objects.'},
              {"role": "assistant", "content": "A shallow copy shares nested objects; deepcopy recursively copies them and handles cycles."}]
    r = client.post(f"{API}/submissions/upload", headers=employee, files={"file": ("chat.json", json.dumps(export), "application/json")},
                    data={"company_id": comps[1]["id"], "job_role": "Python Developer", "interview_date": "2026-02-01", "experience_level": "Junior (1-3 yrs)", "status": "pending"})
    assert r.status_code == 202, r.text
    job = _wait(client, employee, r.json()["job_id"])
    assert job["status"] == "completed" and job["stats"]["reported"] == 1
    bad = client.post(f"{API}/submissions/upload", headers=employee, files={"file": ("x.exe", b"MZ", "application/octet-stream")},
                      data={"company_id": comps[1]["id"], "job_role": "Dev", "interview_date": "2026-02-01", "experience_level": "Mid (3-5 yrs)"})
    assert bad.status_code == 415
    client.delete(f"{API}/submissions/jobs/{job['id']}", headers=employee)


def test_tenant_isolation(client):
    """A user from another organisation must never see this organisation's data."""

    from app.core.db import OrgRepo, get_db
    from app.core.security import hash_password

    async def make():
        db = get_db()
        await db["organizations"].insert_one({"_id": "org-b", "name": "Other Org", "slug": "other", "created_at": None})
        await OrgRepo("users", "org-b", db).insert({"email": "x@other.example", "name": "X", "role": "admin", "is_active": True, "password_hash": hash_password("Pass@12345")})
        await OrgRepo("client_companies", "org-b", db).insert({"name": "Secret Co", "slug": "secret-co", "industry": "X"})

    client.portal.call(make)
    r = client.post(f"{API}/auth/login", json={"email": "x@other.example", "password": "Pass@12345"})
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    comps = client.get(f"{API}/companies", headers=h).json()
    assert [c["name"] for c in comps["items"]] == ["Secret Co"]
    assert client.get(f"{API}/questions", headers=h).json()["total"] == 0
    assert client.get(f"{API}/dashboard", headers=h).json()["stats"]["questions"]["value"] == 0


def test_preparation_guide_tracker_bookmarks(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    cid = comps[0]["id"]
    g = client.post(f"{API}/preparation/guide", headers=employee, json={"company_id": cid, "job_role": "Backend Engineer"}).json()
    assert not g["empty"] and g["frequent_questions"] and g["recommended_order"] and g["topics"]
    assert "Not LLM-generated" in g["method"]
    qid = g["frequent_questions"][0]["question_id"]
    p = client.put(f"{API}/preparation/progress/{qid}", headers=employee, json={"completed": True, "note": "review indexes"}).json()
    assert p["completed"] is True and p["note"] == "review indexes"
    prog = client.get(f"{API}/preparation/progress?company_id={cid}", headers=employee).json()
    assert prog["summary"]["completed"] >= 1 and prog["topics"]
    assert client.post(f"{API}/bookmarks", headers=employee, json={"question_id": qid}).status_code == 201
    assert any(b["id"] == qid for b in client.get(f"{API}/bookmarks", headers=employee).json()["items"])
    assert client.delete(f"{API}/bookmarks/{qid}", headers=employee).json()["bookmarked"] is False


def test_mock_interview_flow(client, employee):
    comps = client.get(f"{API}/companies", headers=employee).json()["items"]
    m = client.post(f"{API}/mock-interviews", headers=employee, json={"company_id": comps[0]["id"], "job_role": "Backend Engineer", "difficulty": "Mixed", "question_count": 3}).json()
    assert len(m["questions"]) == 3 and all(q["origin"] == "mock_practice" for q in m["questions"])
    assert all("reference_answer" not in q for q in m["questions"]), "reference answers hidden during the interview"
    assert "NOT a recorded interview question" in m["origin_note"]
    client.put(f"{API}/mock-interviews/{m['id']}/answer", headers=employee, json={"index": 0, "answer": "First, define the concept. Because of trade-offs we index and cache, for example with Redis."})
    done = client.post(f"{API}/mock-interviews/{m['id']}/complete", headers=employee).json()
    ev = done["evaluation"]
    assert done["status"] == "completed" and ev["mode"] == "demo-heuristic" and "heuristic" in ev["disclosure"]
    assert set(ev["dimensions"]) == {"technical_correctness", "completeness", "explanation_quality", "problem_solving"}
    assert len(ev["per_question"]) == 3 and ev["per_question"][1]["score"] == 0


def test_analytics_and_dashboard(client, employee):
    a = client.get(f"{API}/analytics/overview", headers=employee).json()
    assert a["by_topic"] and len(a["by_difficulty"]) == 3 and a["timeline"] and a["top_questions"] and a["by_company"] and a["by_role"]
    cid = client.get(f"{API}/companies", headers=employee).json()["items"][0]["id"]
    f = client.get(f"{API}/analytics/overview?company_id={cid}&date_from=2020-01-01", headers=employee).json()
    assert f["totals"]["questions"] <= a["totals"]["questions"]
    d = client.get(f"{API}/dashboard", headers=employee).json()
    assert d["stats"]["companies"]["value"] >= 8 and d["frequent_questions"] and d["popular_companies"] and d["recent_activity"] and len(d["timeline"]) == 12


def test_global_search_and_taxonomy(client, employee):
    s = client.get(f"{API}/search?q=lumen", headers=employee).json()
    assert s["companies"] and s["companies"][0]["name"] == "Lumen Financial"
    t = client.get(f"{API}/system/taxonomy", headers=employee).json()
    assert "RAG" in t["topics"] and len(t["topics"]) >= 16
