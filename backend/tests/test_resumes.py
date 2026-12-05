import io

import docx

API = "/api/v1"
JD = """Senior Python Developer
5+ years of experience building backend services.
Required: Python, FastAPI, PostgreSQL, Docker, REST
Nice to have: Kubernetes, Redis
Design and build scalable REST APIs using FastAPI and PostgreSQL.
Deploy services with Docker and maintain CI/CD pipelines.
Bachelor degree in Computer Science."""


def _const(provider):
    """provider_for() replacement that always returns the given fake provider."""
    async def f(*a, **k):
        return provider
    return f


def _resume(name: str, headline: str, skills: str, role: str, bullets: list[str], email: str) -> bytes:
    d = docx.Document()
    for t in (name, headline, email, "Summary", f"{headline} with hands-on delivery experience.", "Skills", skills, "Experience", role, *bullets, "Education", "B.E Computer Science 2015"):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    return b.getvalue()


def _up(client, hdr, data, fn):
    r = client.post(f"{API}/resumes/upload", headers=hdr, files={"file": (fn, data, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert r.status_code == 201, r.text
    return r.json()


def test_resume_flow(client, reviewer, employee):
    py = _resume("Selva Kumar", "Python Developer", "Python, FastAPI, PostgreSQL, Docker, Redis, REST", "Backend Developer at Acme Corp 2018 - Present",
                 ["Built REST APIs with FastAPI and PostgreSQL for payments.", "Deployed services using Docker and CI/CD pipelines."], "selva@x.io")
    java = _resume("Ravi Menon", "Java Engineer", "Java, Spring Boot, MySQL", "Engineer at Globex 2020 - 2022",
                   ["Maintained Spring Boot services and MySQL schemas."], "ravi@x.io")
    selva2 = _resume("Selva Raj", "Frontend Developer", "React, TypeScript, CSS", "UI Developer at Initech 2019 - 2021", ["Built React dashboards."], "selvar@x.io")
    sel = _up(client, reviewer, py, "selva.docx")
    _up(client, reviewer, java, "ravi.docx")
    _up(client, reviewer, selva2, "selva2.docx")

    # A. name only: exact, no JD threshold, original downloadable
    r = client.post(f"{API}/resumes/search", headers=reviewer, json={"name": "Ravi Menon"}).json()
    assert r["mode"] == "name" and len(r["results"]) == 1 and r["results"][0]["matched"] is None
    # duplicate first name -> disambiguation, never a silent guess
    amb = client.post(f"{API}/resumes/search", headers=reviewer, json={"name": "Selva"}).json()
    assert amb["status"] == "ambiguous" and len(amb["candidates"]) == 2
    picked = client.post(f"{API}/resumes/search", headers=reviewer, json={"candidate_id": sel["candidate_id"]}).json()
    assert picked["status"] == "ok" and picked["results"][0]["resume"]["id"] == sel["id"]
    dl = client.get(f"{API}/resumes/{sel['id']}/versions/original/download", headers=reviewer)
    assert dl.status_code == 200 and dl.content[:2] == b"PK"
    cd = dl.headers["content-disposition"]
    assert cd.startswith('attachment; filename="Selva_Kumar_Python_') and '+.docx"' in cd, cd  # Name_Stack_5+ naming for every download

    # B. JD only: threshold applied, Java resume filtered out, Python resume ranked with a breakdown
    jd = client.post(f"{API}/resumes/search", headers=reviewer, json={"jd_text": JD}).json()
    ids = [x["resume"]["id"] for x in jd["results"]]
    assert sel["id"] in ids and all(x["match"]["score"] >= 50 for x in jd["results"])
    top = jd["results"][0]
    assert top["resume"]["id"] == sel["id"] and set(top["match"]["breakdown"]) == {"skills", "experience", "responsibilities", "keywords"}
    assert "education" not in top["match"]["breakdown"] and top["match"]["breakdown"]["keywords"]["weight"] == 15
    assert "kubernetes" in top["match"]["missing_preferred"]

    # C. name + JD: score shown for the named candidate even when below threshold
    nj = client.post(f"{API}/resumes/search", headers=reviewer, json={"name": "Ravi Menon", "jd_text": JD}).json()
    assert nj["mode"] == "name+jd" and nj["results"][0]["matched"] is False and "python" in nj["results"][0]["match"]["missing_skills"]

    # D. instant draft: DRAFT label, PDF + DOCX downloads work
    v = client.post(f"{API}/resumes/{sel['id']}/instant-generate", headers=reviewer, json={"template": "ats", "jd_id": jd["jd"]["id"]})
    assert v.status_code == 201 and v.json()["label"] == "DRAFT - INSTANT VERSION"
    vid = v.json()["id"]
    ks = v.json()["keyword_suggestions"]
    assert "python" in ks["already_present"] and "kubernetes" in ks["missing_preferred"]
    assert "kubernetes" in client.get(f"{API}/resumes/{sel['id']}/versions/{vid}/preview", headers=reviewer).json()["content"]["sections"]["skills"].lower()  # JD skills are added to the draft
    assert "kubernetes" in [k.lower() for k in v.json()["added_keywords"]]
    assert client.post(f"{API}/resumes/{sel['id']}/instant-generate", headers=reviewer, json={}).status_code == 422  # Instant requires a JD
    prev = client.get(f"{API}/resumes/{sel['id']}/versions/{vid}/preview", headers=reviewer).json()["content"]
    assert prev["sections"]["skills"].split(", ")[:4] == ["Python", "FastAPI", "PostgreSQL", "Docker"]  # JD-matching skills first, nothing added
    pdf = client.get(f"{API}/resumes/{sel['id']}/versions/{vid}/download?format=pdf", headers=reviewer)
    dx = client.get(f"{API}/resumes/{sel['id']}/versions/{vid}/download?format=docx", headers=reviewer)
    assert pdf.content[:5] == b"%PDF-" and dx.content[:2] == b"PK"
    assert len(client.get(f"{API}/resumes/{sel['id']}/versions", headers=reviewer).json()["items"]) == 2  # original untouched + draft

    # H. access control: an employee cannot see or download another user's resume
    assert client.get(f"{API}/resumes/{sel['id']}/versions", headers=employee).status_code == 404
    assert client.get(f"{API}/resumes/{sel['id']}/versions/original/download", headers=employee).status_code == 404
    assert client.get(f"{API}/resumes/{sel['id']}/versions/original/download").status_code == 401
    assert client.post(f"{API}/resumes/search", headers=employee, json={"jd_text": JD}).json()["results"] == []


def test_upload_validation(client, reviewer):
    bad = client.post(f"{API}/resumes/upload", headers=reviewer, files={"file": ("x.exe", b"MZ....", "application/octet-stream")})
    assert bad.status_code == 415
    fake = client.post(f"{API}/resumes/upload", headers=reviewer, files={"file": ("x.pdf", b"not a pdf at all", "application/pdf")})
    assert fake.status_code == 400
    assert client.post(f"{API}/resumes/search", headers=reviewer, json={}).status_code == 422


class AgentLLM:
    """Routes by system prompt so each agent gets its own canned reply; records which agents were called."""

    is_demo, model = False, "fake"

    def __init__(self):
        self.called = []

    async def _complete(self, system, user, max_tokens=0):
        import json

        if "analyse a job description" in system:
            self.called.append("jd")
            return json.dumps({"title": "Backend Engineer", "required_skills": ["python", "fastapi"], "preferred_skills": ["kubernetes"], "min_years": 3,
                               "responsibilities": ["Build REST APIs"], "education": [], "keywords": ["python", "fastapi", "kubernetes", "observability"]})
        if "search intent" in system:
            self.called.append("intent")
            return json.dumps({"candidate_name": "Ravi Menon", "wants_jd_match": True})
        if "evaluate how well" in system:
            self.called.append("match")
            return json.dumps({"experience": {"score": 80, "reason": "solid"}, "responsibilities": {"score": 60, "reason": "partial"}, "strengths": ["APIs"], "gaps": ["k8s"]})
        if "quick resume draft" in system:
            self.called.append("instant")
            return json.dumps({"keywords_to_add": ["observability", "kubernetes"]})
        raise AssertionError("unexpected agent prompt")


def test_agents_and_vector_store(client, reviewer, monkeypatch):
    from app.modules.resumes import router as rr


    llm = AgentLLM()
    monkeypatch.setattr(rr, "provider_for", _const(llm))
    r = client.post(f"{API}/resumes/search", headers=reviewer, json={"name": "Find Ravi Menon's resume please", "jd_text": JD}).json()
    assert r["status"] == "ok" and r["vector_store"] == "qdrant" and r["trace"][:2] == ["intent", "resolve"] and "retrieve" in r["trace"]
    assert {"intent", "jd", "match"} <= set(llm.called)  # the Intent, JD Analysis and Matching agents ran
    assert r["jd"]["analysis_by"] == "llm" and r["jd"]["required_skills"] == ["python", "fastapi"]
    top = r["results"][0]
    assert top["resume"]["candidate_name"] == "Ravi Menon" and top["match"]["scored_by"] == "llm"
    assert top["match"]["breakdown"]["experience"]["score"] == 80 and top["match"]["breakdown"]["responsibilities"]["score"] == 60
    # Instant Resume Agent picks the keywords
    v = client.post(f"{API}/resumes/{top['resume']['id']}/instant-generate", headers=reviewer, json={"jd_id": r["jd"]["id"]})
    assert v.json()["keywords_by"] == "llm" and [k.lower() for k in v.json()["added_keywords"]] == ["kubernetes"]  # "observability" is not a recognised technology or a JD skill, so the precision filter drops it and "instant" in llm.called


def test_orgrepo_accepts_pymongo_style_database():
    """Real pymongo Database objects raise on bool(); OrgRepo must compare with None (regression: 500 on every request with MongoDB)."""
    from app.core.db import OrgRepo

    class StrictDb(dict):
        def __bool__(self):
            raise NotImplementedError("Database objects do not implement truth value testing")

    assert OrgRepo("users", "org", StrictDb(users="collection")).col == "collection"


def test_legacy_chunks_are_migrated_and_searchable(client, reviewer):
    """Regression (500 on search): chunks saved before the Qdrant index had no key/version_id; ensure_indexed must migrate them, not crash."""
    import asyncio

    from app.core.db import OrgRepo, get_db
    from app.modules.resumes import vectorstore

    d = docx.Document()
    for t in ("Legacy Person", "Python Developer", "Summary", "Backend developer.", "Skills", "Python, FastAPI, Docker", "Experience", "Developer at Old Co 2018 - 2022", "Built Python APIs."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = _up(client, reviewer, b.getvalue(), "legacy.docx")

    async def strip_and_wipe():
        org = (await get_db()["resume_chunks"].find_one({"resume_id": up["id"]}))["organization_id"]
        repo = OrgRepo("resume_chunks", org)
        await repo.update_many({"resume_id": up["id"]}, {"$unset": {"key": "", "version_id": "", "approval_status": ""}, "$set": {"embedding": [0.1, 0.2]}})
        await vectorstore.delete_where(org, resume_id=up["id"])

    asyncio.run(strip_and_wipe())
    r = client.post(f"{API}/resumes/search", headers=reviewer, json={"name": "Legacy Person", "jd_text": JD})
    assert r.status_code == 200 and r.json()["results"][0]["resume"]["candidate_name"] == "Legacy Person"


def test_responsibilities_section_and_reparse(client, reviewer):
    d = docx.Document()
    for t in ("Rhea Menon", "Python Developer", "Summary", "Backend developer.", "Responsibilities", "Designed REST APIs with FastAPI.", "Deployed services with Docker.",
              "Skills", "Python, FastAPI, Docker", "Experience", "Developer at Acme 2019 - 2023", "Built APIs."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = _up(client, reviewer, b.getvalue(), "rhea.docx")
    v = client.post(f"{API}/resumes/{up['id']}/instant-generate", headers=reviewer, json={"jd_id": client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": JD}).json()["id"]})
    c = client.get(f"{API}/resumes/{up['id']}/versions/{v.json()['id']}/preview", headers=reviewer).json()["content"]
    assert c["sections"]["responsibilities"].startswith("Designed REST APIs") and "Responsibilities" not in c["sections"]["summary"]
    rp = client.post(f"{API}/resumes/{up['id']}/reparse", headers=reviewer)
    assert rp.status_code == 200 and "responsibilities" in rp.json()["sections"]
    assert client.post(f"{API}/resumes/{up['id']}/reparse").status_code == 401


def test_project_level_responsibilities_label_does_not_split_experience():
    from app.modules.resumes import parsing

    txt = "\n".join(["Asha Rao", "Summary", "Backend dev.", "Responsibilities", "Built APIs.", "Skills", "Python, FastAPI", "Work Experience", "Project Name: Alpha 2020 - 2022",
                     "Responsibilities:", "Designed the data layer.", "Project Name: Beta 2022 - 2024", "Responsibilities:", "Led the migration."])
    p = parsing.parse_resume(txt)
    assert p.sections["responsibilities"] == "Built APIs."  # only the top-level one
    assert "Designed the data layer." in p.sections["experience"] and "Led the migration." in p.sections["experience"]


def test_project_name_lines_become_separate_blocks():
    from app.modules.resumes import parsing

    p = parsing.parse_resume("\n".join(["Asha Rao", "Skills", "Python", "Work Experience", "Project Name: Alpha", "Built APIs.", "Project Name: Beta", "Led migration."]))
    assert [r["title"] for r in p.roles] == ["Alpha", "Beta"] and p.roles[1]["text"] == "Led migration."


def test_compare_marks_removed_added_and_changed_words():
    from app.modules.resumes import compare

    old = {"name": "Dev", "headline": "AI Engineer | 5+ years", "email": "", "sections": {"summary": "Built APIs with Node.js.\nMentored the team.", "skills": "Python, Node.js"},
           "roles": [{"title": "Alpha", "company": "", "dates": "", "text": "Technologies: Node.js\nBuilt the order API.\nOld detail kept out."}]}
    new = {"name": "Dev", "headline": "Backend Developer | 5+ years", "email": "", "sections": {"summary": "Built APIs with Node.js.\nLed and mentored the team.\nNew paragraph.", "skills": "Python, Node.js"},
           "roles": [{"title": "Alpha", "company": "", "dates": "", "text": "Technologies: Node.js\nDeveloped the order API."}]}
    d = compare.compare(old, new)
    by = {b["key"]: b for b in d["blocks"]}
    head = by["header"]["rows"]
    changed = next(r for r in head if r["kind"] == "changed")
    assert [t["t"] for t in changed["old"] if t["op"] == "del"] == ["AI", " ", "Engineer"] or any(t["op"] == "del" for t in changed["old"])
    assert any(t["op"] == "ins" and "Backend" in t["t"] for t in changed["new"])
    summ = by["summary"]["rows"]
    assert [r["kind"] for r in summ] == ["same", "changed", "added"]  # reworded line is 'changed', new paragraph is 'added'
    role = by["experience:0"]["rows"]
    assert {r["kind"] for r in role} >= {"same", "changed", "removed"} and by["skills"]["status"] == "unchanged"
    assert d["stats"]["removed"] >= 1 and d["stats"]["added"] >= 1 and d["stats"]["changed"] >= 2


def test_version_diff_endpoint(client, reviewer):
    d = docx.Document()
    for t in ("Diff Person", "Python Developer", "Summary", "Backend developer.", "Skills", "Python, FastAPI, Docker", "Experience", "Developer at Acme 2019 - 2023", "Built Python APIs."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = _up(client, reviewer, b.getvalue(), "diffp.docx")
    jd = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": JD}).json()["id"]
    v = client.post(f"{API}/resumes/{up['id']}/instant-generate", headers=reviewer, json={"jd_id": jd}).json()
    r = client.get(f"{API}/resumes/{up['id']}/versions/{v['id']}/diff", headers=reviewer)
    assert r.status_code == 200 and r.json()["version"]["kind"] == "instant" and r.json()["blocks"] and "stats" in r.json()
    assert client.get(f"{API}/resumes/{up['id']}/versions/original/diff", headers=reviewer).status_code == 400  # nothing to compare an upload with
    assert client.get(f"{API}/resumes/{up['id']}/versions/{v['id']}/diff").status_code == 401


def test_instant_drafts_list_is_scoped_to_the_user(client, reviewer, employee):
    d = docx.Document()
    for t in ("Draft Lister", "Python Developer", "Skills", "Python, FastAPI", "Experience", "Developer at Acme 2019 - 2023", "Built Python APIs."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = _up(client, reviewer, b.getvalue(), "lister.docx")
    jd = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": JD}).json()["id"]
    v = client.post(f"{API}/resumes/{up['id']}/instant-generate", headers=reviewer, json={"jd_id": jd}).json()
    mine = client.get(f"{API}/resume-drafts", headers=reviewer).json()["items"]
    row = next(x for x in mine if x["id"] == v["id"])
    assert row["candidate_name"] == "Draft Lister" and row["jd_title"] and row["jd_id"] == jd and row["template"]
    assert all(x["id"] != v["id"] for x in client.get(f"{API}/resume-drafts", headers=employee).json()["items"])  # another user never sees it
    assert client.get(f"{API}/resume-drafts").status_code == 401


def test_ai_key_settings_are_encrypted_scoped_and_used(client, reviewer, employee, admin, monkeypatch):
    import asyncio

    from app.ai import resolver
    from app.core.db import get_db
    from app.core.secrets import decrypt

    KEY = "yk_live_TestKey1234567890abcd"
    r = client.put(f"{API}/settings/ai", headers=employee, json={"scope": "me", "base_url": "https://llm.example.test/v1", "model": "openai/gpt-test", "api_key": KEY})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["personal"]["configured"] and body["personal"]["key_hint"] == "yk_live••••abcd" and KEY not in r.text  # write-only: masked hint, never the key
    assert body["effective"]["source"] == "personal" and body["effective"]["model"] == "openai/gpt-test"
    row = asyncio.run(get_db()["ai_settings"].find_one({"scope": "user"}))
    assert KEY not in str(row) and row["api_key_enc"] != KEY and decrypt(row["api_key_enc"]) == KEY  # encrypted at rest, reversible only with the server secret

    # org scope: admins only; employees/reviewers get 403
    assert client.put(f"{API}/settings/ai", headers=reviewer, json={"scope": "org", "api_key": "k"}).status_code == 403
    assert client.put(f"{API}/settings/ai", headers=admin, json={"scope": "org", "api_key": "yk_live_OrgKey000000000zzzz", "model": "openai/gpt-org"}).status_code == 200
    # resolution: personal key wins for its owner; everyone else falls back to the organisation key
    me = client.get(f"{API}/auth/me", headers=employee).json()
    org_id = me["organization"]["id"]

    async def who(uid):
        p = await resolver.provider_for(org_id, uid)
        return p.model, p._api_key

    assert asyncio.run(who(me["id"])) == ("openai/gpt-test", KEY)
    assert asyncio.run(who("someone-else")) == ("openai/gpt-org", "yk_live_OrgKey000000000zzzz")
    # keeping the stored key when the form leaves it empty; validation of the base URL
    assert client.put(f"{API}/settings/ai", headers=employee, json={"scope": "me", "model": "openai/gpt-test-2"}).json()["personal"]["model"] == "openai/gpt-test-2"
    assert client.put(f"{API}/settings/ai", headers=employee, json={"scope": "me", "base_url": "not a url", "api_key": "x"}).status_code == 422
    assert client.put(f"{API}/settings/ai", headers=employee, json={"scope": "me", "api_key": ""}).status_code == 200  # empty key keeps the stored one

    # test-connection reports the provider's answer without saving anything
    from app.ai import providers as P

    async def ok(self, system, user, max_tokens=0):
        assert self._api_key == "typed-key" and self._base_url == "https://llm.example.test/v1"
        return "{}"

    monkeypatch.setattr(P.OpenAIProvider, "_complete", ok)
    t = client.post(f"{API}/settings/ai/test", headers=employee, json={"scope": "me", "base_url": "https://llm.example.test/v1", "api_key": "typed-key"}).json()
    assert t["ok"] is True and "Connected" in t["message"]

    # delete returns to the next scope
    assert client.delete(f"{API}/settings/ai?scope=me", headers=employee).json()["personal"]["configured"] is False
    assert client.delete(f"{API}/settings/ai?scope=org", headers=employee).status_code == 403
    assert client.delete(f"{API}/settings/ai?scope=org", headers=admin).json()["organization"]["configured"] is False
    assert client.get(f"{API}/settings/ai").status_code == 401


def test_upload_stream_reports_real_progress_and_errors(client, reviewer):
    import json as _json

    d = docx.Document()
    for t in ("Stream Person", "Python Developer", "Summary", "Backend developer.", "Skills", "Python, FastAPI, Docker", "Experience", "Developer at Acme 2019 - 2023", "Built Python APIs.", "Education", "B.E 2015"):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    r = client.post(f"{API}/resumes/upload?stream=true", headers=reviewer, files={"file": ("stream.docx", b.getvalue(), "application/octet-stream")})
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/x-ndjson")
    msgs = [_json.loads(x) for x in r.text.splitlines() if x.strip()]
    pcts = [m["pct"] for m in msgs]
    assert pcts == sorted(pcts) and pcts[0] <= 5 and pcts[-1] == 100 and len(set(pcts)) >= 6  # monotonic, from start to 100, through several stages
    assert any("Embedding" in m.get("stage", "") for m in msgs)
    done = msgs[-1]
    assert done["done"] is True and done["resume"]["candidate_name"] == "Stream Person" and done["resume"]["chunks"] >= 1
    # a bad file fails inside the stream with the same message the plain endpoint would give
    bad = client.post(f"{API}/resumes/upload?stream=true", headers=reviewer, files={"file": ("x.pdf", b"not a pdf", "application/pdf")})
    last = _json.loads(bad.text.splitlines()[-1])
    assert last["error"] and last["status"] == 400


def test_saved_jd_list_is_scoped(client, reviewer, employee):
    mine = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": JD}).json()
    items = client.get(f"{API}/jd", headers=reviewer).json()["items"]
    row = next(x for x in items if x["id"] == mine["id"])
    assert row["title"] and row["preview"].startswith("Senior Python Developer") and row["skills"]
    assert all(x["id"] != mine["id"] for x in client.get(f"{API}/jd", headers=employee).json()["items"])
    full = client.get(f"{API}/jd/{mine['id']}", headers=reviewer).json()
    assert full["text"].startswith("Senior Python Developer") and full["title"]  # the full text, so the UI never shows an empty box
    assert client.get(f"{API}/jd/{mine['id']}", headers=employee).status_code == 404 and client.get(f"{API}/jd/{mine['id']}").status_code == 401
    assert client.get(f"{API}/jd").status_code == 401


def test_instant_download_name_uses_the_jd_stack():
    from app.modules.resumes.router import _stack_of, download_name

    assert _stack_of("Senior Python Developer (3-4 Years Experience) - Remote") == "Python"
    assert _stack_of("Java Spring Boot Developer") == "Java Spring Boot"
    assert _stack_of("Full Stack Engineer | Hybrid") == "Full Stack"
    r = {"candidate_name": "Selva Kumar", "headline": "AI Engineer | 5+ years", "years": 8.0}
    assert download_name(r, {"kind": "original"}, "Java Developer") == "Selva_Kumar_AI_8+"  # the upload keeps the resume's own stack
    assert download_name(r, {"kind": "instant"}, "Senior Java Developer") == "Selva_Kumar_Java_8+"  # Instant: the JD's stack
    assert download_name(r, {"kind": "instant"}, None) == "Selva_Kumar_AI_8+"  # no JD title -> headline
    assert download_name(r, {"kind": "enhanced", "content": {"headline": "Python Backend Developer | 5+ years"}}, "Java Developer") == "Selva_Kumar_Python Backend_8+"


def test_instant_download_header_carries_the_jd_stack(client, reviewer):
    d = docx.Document()
    for t in ("Name Stacker", "AI Engineer", "Skills", "Python, Java, Docker", "Experience", "Developer at Acme 2016 - 2023", "Built services."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = _up(client, reviewer, b.getvalue(), "stacker.docx")
    jd = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": "Java Spring Boot Developer\nRequired: Java, Spring Boot, Docker\nBuild services with Java."}).json()["id"]
    v = client.post(f"{API}/resumes/{up['id']}/instant-generate", headers=reviewer, json={"jd_id": jd}).json()
    cd = client.get(f"{API}/resumes/{up['id']}/versions/{v['id']}/download?format=pdf", headers=reviewer).headers["content-disposition"]
    assert 'filename="Name_Stacker_Java Spring Boot_' in cd and '+.pdf"' in cd, cd  # JD stack, not the resume's "AI"
    assert 'filename="Name_Stacker_AI_' in client.get(f"{API}/resumes/{up['id']}/versions/original/download", headers=reviewer).headers["content-disposition"]
