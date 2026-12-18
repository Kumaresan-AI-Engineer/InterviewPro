import io
import json
import time
import zipfile

import docx
import pytest

from app.modules.resumes import workflow

API = "/api/v1"
JD = "Senior Python Developer\n5+ years building backend services.\nRequired: Python, FastAPI, PostgreSQL, Docker\nDesign and build REST APIs using FastAPI."
GOOD = {"summary": "Python developer experienced in FastAPI and PostgreSQL REST APIs.", "skills": ["Python", "FastAPI", "PostgreSQL", "Docker"],
        "roles": [{"bullets": ["Designed REST APIs using FastAPI and PostgreSQL for payments.", "Deployed services using Docker and CI/CD pipelines."]}], "projects": []}


def _const(provider):
    """provider_for() replacement that always returns the given fake provider."""
    async def f(*a, **k):
        return provider
    return f


class FakeLLM:
    is_demo, model = False, "fake-gpt"

    def __init__(self, replies):
        self.replies, self.calls, self.prompts = list(replies), 0, []

    async def _complete(self, system, user, max_tokens=0):
        self.prompts.append(user)
        r = self.replies[min(self.calls, len(self.replies) - 1)]
        self.calls += 1
        return r if isinstance(r, str) else json.dumps(r)


def _wait(client, hdr, job_id, tries=3):
    """Long-poll: one request blocks server-side until the job finishes (no per-second polling)."""
    for _ in range(tries):
        j = client.get(f"{API}/jobs/{job_id}/status?wait=20", headers=hdr).json()
        if j["status"] in ("succeeded", "failed"):
            return j
    raise AssertionError("job did not finish")


@pytest.fixture(scope="module")
def setup(client, reviewer):
    d = docx.Document()
    for t in ("Dana Whitfield", "Python Developer", "dana@x.io", "Summary", "Backend developer.", "Skills", "Python, FastAPI, PostgreSQL, Docker, REST", "Experience",
              "Backend Developer at Acme Corp 2018 - Present", "Built REST APIs with FastAPI and PostgreSQL for payments.", "Deployed services using Docker and CI/CD pipelines.",
              "Education", "B.E Computer Science 2015"):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    res = client.post(f"{API}/resumes/upload", headers=reviewer, files={"file": ("dana.docx", b.getvalue(), "application/octet-stream")}).json()
    jd = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": JD}).json()
    return res, jd


def _enhance(client, hdr, rid, jd_id, **kw):
    r = client.post(f"{API}/resumes/{rid}/enhance", headers=hdr, json={"jd_id": jd_id, **kw})
    assert r.status_code == 202, r.text
    return _wait(client, hdr, r.json()["job_id"])


def test_update_requires_llm(client, reviewer, setup):
    res, jd = setup
    r = client.post(f"{API}/resumes/{res['id']}/enhance", headers=reviewer, json={"jd_id": jd["id"]})
    assert r.status_code == 503 and "OPENAI_API_KEY" in r.json()["detail"]


def test_enhance_revise_approve(client, reviewer, employee, monkeypatch, setup):
    res, jd = setup
    rid = res["id"]
    # first attempt invents Kubernetes + a metric -> rejected by the validation agent; second attempt is clean
    bad = {**GOOD, "skills": ["Kubernetes", *GOOD["skills"]], "roles": [{"bullets": ["Cut latency by 40% using Kubernetes."]}]}
    llm = FakeLLM([bad, GOOD])
    monkeypatch.setattr(workflow, "provider_for", _const(llm))
    job = _enhance(client, reviewer, rid, jd["id"], template="professional")
    assert job["status"] == "succeeded" and llm.calls == 2
    assert "Unsupported skill/tool 'kubernetes'" in llm.prompts[1] and "40%" in llm.prompts[1]  # issues are fed back to the agent
    vid = job["version_id"]
    vs = client.get(f"{API}/resumes/{rid}/versions", headers=reviewer).json()["items"]
    assert {v["kind"] for v in vs} == {"original", "enhanced"} and next(v for v in vs if v["id"] == vid)["status"] == "draft"
    pdf = client.get(f"{API}/resumes/{rid}/versions/{vid}/download?format=pdf", headers=reviewer)
    dx = client.get(f"{API}/resumes/{rid}/versions/{vid}/download?format=docx", headers=reviewer)
    assert pdf.content[:5] == b"%PDF-" and dx.content[:2] == b"PK"  # downloadable before approval
    prev = client.get(f"{API}/resumes/{rid}/versions/{vid}/preview", headers=reviewer).json()
    assert prev["content"]["roles"][0]["company"] == "Acme Corp" and prev["content"]["sections"]["education"].startswith("B.E")  # identity/education copied from source
    assert client.get(f"{API}/resumes/{rid}/versions/original/download", headers=reviewer).content[:2] == b"PK"  # original untouched

    # revision -> a NEW version that points at its parent; instructions reach the agent
    llm.replies, llm.calls = [GOOD], 0
    rv = client.post(f"{API}/resumes/{rid}/request-revision", headers=reviewer, json={"version_id": vid, "instructions": "Make the summary shorter"})
    assert rv.status_code == 202
    j2 = _wait(client, reviewer, rv.json()["job_id"])
    assert j2["status"] == "succeeded" and j2["version_id"] != vid and "Make the summary shorter" in llm.prompts[-1]
    v2 = j2["version_id"]

    # access control
    assert client.post(f"{API}/resumes/{rid}/enhance", headers=employee, json={"jd_id": jd["id"]}).status_code == 404
    assert client.post(f"{API}/resumes/{rid}/approve", headers=employee, json={"version_id": v2}).status_code == 404

    # approve -> files promoted, previous approval superseded, idempotent index job runs
    ap = client.post(f"{API}/resumes/{rid}/approve", headers=reviewer, json={"version_id": v2})
    assert ap.status_code == 200
    for _ in range(40):
        ix = client.get(f"{API}/indexing-jobs/{ap.json()['indexing_job_id']}", headers=reviewer).json()
        if ix["status"] in ("done", "failed"):
            break
        time.sleep(0.1)
    assert ix["status"] == "done" and ix["chunks"] >= 2
    assert client.post(f"{API}/resumes/{rid}/approve", headers=reviewer, json={"version_id": v2}).status_code == 409
    states = {v["id"]: v["status"] for v in client.get(f"{API}/resumes/{rid}/versions", headers=reviewer).json()["items"]}
    assert states[v2] == "approved" and states[vid] == "revision_requested"
    assert client.get(f"{API}/resumes/{rid}/versions/{v2}/download?format=pdf", headers=reviewer).content[:5] == b"%PDF-"


def test_persistent_fabrication_fails_without_a_version(client, reviewer, monkeypatch, setup):
    res, jd = setup
    before = len(client.get(f"{API}/resumes/{res['id']}/versions", headers=reviewer).json()["items"])
    monkeypatch.setattr(workflow, "provider_for", _const(FakeLLM([{**GOOD, "summary": "Python developer who also runs Kubernetes clusters."}])))
    job = _enhance(client, reviewer, res["id"], jd["id"])
    assert job["status"] == "failed" and "Validation failed" in job["error"]
    assert len(client.get(f"{API}/resumes/{res['id']}/versions", headers=reviewer).json()["items"]) == before


def _tpl_docx(font="Georgia", macro=False):
    d = docx.Document()
    d.styles["Normal"].font.name = font
    d.add_paragraph("template")
    b = io.BytesIO()
    d.save(b)
    if not macro:
        return b.getvalue()
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(b.getvalue())) as zi, zipfile.ZipFile(out, "w") as zo:
        for n in zi.namelist():
            zo.writestr(n, zi.read(n))
        zo.writestr("word/vbaProject.bin", b"\x00evil")
    return out.getvalue()


def test_template_upload_default_and_validation(client, reviewer, employee, setup):
    res, jdrow = setup
    jdid = jdrow["id"]
    up = client.post(f"{API}/templates/upload", headers=reviewer, files={"file": ("brand.docx", _tpl_docx(), "application/octet-stream")})
    assert up.status_code == 201 and up.json()["spec"]["font"] == "Georgia"
    tid = up.json()["id"]
    assert client.get(f"{API}/templates/{tid}/preview", headers=reviewer).content[:5] == b"%PDF-"
    emp = client.post(f"{API}/templates/upload", headers=employee, files={"file": ("a.docx", _tpl_docx(), "application/octet-stream")})
    assert emp.status_code == 201  # any user can upload a template
    assert client.post(f"{API}/templates/upload", headers=reviewer, files={"file": ("m.docx", _tpl_docx(macro=True), "application/octet-stream")}).status_code == 400
    assert client.post(f"{API}/templates/upload", headers=reviewer, files={"file": ("x.html", b"<style>body{font-family:Arial}</style><script>alert(1)</script>", "text/html")}).status_code == 400
    ok = client.post(f"{API}/templates/upload", headers=reviewer, files={"file": ("y.html", b"<style>body{font-family:'Times New Roman';font-size:12pt;margin:20mm}</style>", "text/html")})
    assert ok.status_code == 201 and ok.json()["spec"]["pdf_font"] == "Times" and ok.json()["spec"]["margin_mm"] == 20
    assert client.put(f"{API}/templates/{tid}/default", headers=reviewer).status_code == 200
    items = client.get(f"{API}/templates", headers=reviewer).json()["items"]
    assert [t["id"] for t in items if t["is_default"]] == [tid]
    emp_items = client.get(f"{API}/templates", headers=employee).json()["items"]
    assert [t["id"] for t in emp_items if t["is_default"]] == ["modern"]  # defaults are per user
    assert client.put(f"{API}/templates/{emp.json()['id']}/default", headers=employee).status_code == 200
    v = client.post(f"{API}/resumes/{res['id']}/instant-generate", headers=reviewer, json={"jd_id": jdid})
    assert v.status_code == 201 and v.json()["template"] == "brand"  # no template chosen -> the uploaded default is used
    client.put(f"{API}/templates/modern/default", headers=reviewer)


def test_stuck_queued_job_is_failed_only_after_90s(client, reviewer):
    """The safety net must not fail a fresh queued job, and must fail one nobody picked up for > 90 s."""
    import asyncio
    from datetime import timedelta

    from app.core.db import get_db
    from app.core.utils import new_id, now

    async def seed():
        db = get_db()
        org = (await db["users"].find_one({}))["organization_id"]
        fresh, old = new_id(), new_id()
        base = {"kind": "enhance", "status": "queued", "resume_id": "r", "requested_by": "x", "runner": "celery", "organization_id": org}
        await db["resume_jobs"].insert_many([{**base, "_id": fresh, "created_at": now()}, {**base, "_id": old, "created_at": now() - timedelta(seconds=120)}])
        return fresh, old

    fresh, old = asyncio.run(seed())
    assert client.get(f"{API}/jobs/{fresh}/status", headers=reviewer).json()["status"] == "queued"
    j = client.get(f"{API}/jobs/{old}/status", headers=reviewer).json()
    assert j["status"] == "failed" and "No worker" in j["error"]


def test_skills_and_project_technologies_are_never_model_output():
    """Regression (3 failed attempts): the model re-worded skill items ('API & Protocols: GraphQL') and the validator rejected them. Skills/technology lines now come
    from the source and are only re-ordered by JD relevance - a Node project stays Node even when the JD asks for Python."""
    from app.modules.resumes import enhance

    src = {"name": "Dev", "headline": "", "email": "", "text": "LANGUAGES: JavaScript, Python, SQL\nFrameworks: Express, FastAPI, React\nTechnologies: Next.js (React, SSR), Node.js, Python, PostgreSQL\nBuilt the API.",
           "sections": {"skills": "LANGUAGES: JavaScript, Python, SQL\nFrameworks: Express, FastAPI, React", "summary": "x"},
           "roles": [{"title": "Alpha", "company": "", "dates": "", "text": "Technologies: Next.js (React, SSR), Node.js, Python, PostgreSQL\nBuilt the API."}]}
    jd = {"required_skills": ["python", "fastapi"], "preferred_skills": [], "keywords": ["python"]}
    # the model returns made-up skill phrases - they must have no effect
    out = {"summary": "Backend dev.", "skills": ["AI workflows and agent orchestration", "Amazon Textract"], "roles": [{"bullets": ["Built the API with Node.js and Python."]}], "projects": []}
    opts = {"improve_summary": True, "optimize_skills": True, "enhance_experience": True}
    assert enhance.validation_agent(src, out, opts) == []
    c = enhance.assemble(src, out, opts, jd)
    assert c["sections"]["skills"] == "LANGUAGES: Python, JavaScript, SQL\nFrameworks: FastAPI, Express, React"  # same items, JD ones first, structure kept
    lines = c["roles"][0]["text"].splitlines()
    assert lines[0] == "Technologies: Python, Next.js (React, SSR), Node.js, PostgreSQL"  # real stack kept (Node.js still there), Python moved first
    assert "Built the API with Node.js and Python." in lines


def _src():
    summary = "Backend engineer with 5 years of experience.\nWorked as a technical lead mentoring a team.\nStrong with AWS and CI/CD pipelines."
    role = "Technologies: Node.js, Express, MongoDB\nBuilt the order API used by 3 services.\nDeployed to AWS with CI/CD.\nMentored two junior developers."
    return {"name": "Dev", "headline": "AI Engineer | 5+ years", "email": "", "text": f"{summary}\n{role}\nPython AWS", "sections": {"summary": summary, "skills": "Python, Node.js, AWS"},
            "roles": [{"title": "Project Alpha", "company": "", "dates": "", "text": role}]}


def test_update_never_removes_content_and_retargets_the_headline():
    from app.modules.resumes import enhance

    src, opts = _src(), {"improve_summary": True, "optimize_skills": True, "enhance_experience": True}
    keep_all = {"headline": "Backend Developer", "summary": "Backend engineer with 5 years of experience.\nTechnical lead who mentored a team.\nStrong with AWS and CI/CD pipelines.",
                "roles": [{"bullets": ["Built the order API used by 3 services.", "Deployed to AWS with CI/CD.", "Mentored two junior developers."]}], "projects": []}
    assert enhance.validation_agent(src, keep_all, opts) == []
    c = enhance.assemble(src, keep_all, opts, {"required_skills": ["python"], "preferred_skills": [], "keywords": []})
    assert c["headline"] == "Backend Developer | 5+ years | Python"  # role from the JD, the resume's own years kept, then the main stack it really has
    assert c["roles"][0]["title"] == "Project Alpha" and c["roles"][0]["text"].startswith("Technologies: Node.js, Express, MongoDB")  # tech never swapped, title untouched

    dropped = {**keep_all, "roles": [{"bullets": ["Built the order API used by 3 services."]}]}  # 3 source lines -> 1 bullet
    assert any("nothing may be removed" in i for i in enhance.validation_agent(src, dropped, opts))
    short = {**keep_all, "summary": "Backend engineer."}  # shortened summary
    assert any("summary must keep" in i for i in enhance.validation_agent(src, short, opts))
    bad_head = {**keep_all, "headline": "Kubernetes Platform Engineer"}  # technology the resume does not contain -> headline ignored, resume's own kept
    assert enhance.assemble(src, bad_head, opts)["headline"] == "AI Engineer | 5+ years"


def test_candidate_confirmed_skills_are_added_where_the_candidate_says_and_nowhere_else():
    from app.modules.resumes import enhance

    src, opts = _src(), {"improve_summary": True, "optimize_skills": True, "enhance_experience": True}
    jd = {"required_skills": ["langgraph", "python"], "preferred_skills": [], "keywords": []}
    out = {"headline": "AI Application Developer", "summary": "Backend engineer with 5 years of experience.\nTechnical lead who mentored a team.\nStrong with AWS and CI/CD pipelines.",
           "roles": [{"bullets": ["Built the order API used by 3 services with LangGraph agents.", "Deployed to AWS with CI/CD.", "Mentored two junior developers."]}], "projects": []}
    # without the candidate's confirmation LangGraph (not in the resume) is rejected, in bullets and in the headline
    assert any("langgraph" in i.lower() for i in enhance.validation_agent(src, out, opts))
    confirmed = [{"skill": "LangGraph", "roles": [0]}, {"skill": "RAG", "roles": []}]
    assert enhance.validation_agent(src, {**out, "headline": "LangGraph Developer"}, opts, confirmed) == []  # user-provided facts are allowed
    c = enhance.assemble(src, {**out, "headline": "LangGraph Developer"}, opts, jd, confirmed)
    assert c["sections"]["skills"].splitlines()[-1] == "AI Profile: LangGraph, RAG"  # Skills section
    assert c["roles"][0]["text"].splitlines()[0] == "Technologies: LangGraph, Node.js, Express, MongoDB"  # ONLY the chosen project, and its real stack is kept
    assert c["headline"] == "Backend Developer | 5+ years | LangGraph, Python"
    c2 = enhance.assemble(src, out, opts, jd, [{"skill": "RAG", "roles": []}])
    assert "RAG" not in c2["roles"][0]["text"] and "Node.js" in c2["roles"][0]["text"]  # skills-only confirmation never touches a project


def test_skill_gap_endpoint_lists_what_the_resume_lacks_and_its_projects(client, reviewer, employee):
    d = docx.Document()
    for t in ("Gap Person", "Full Stack Developer", "Skills", "React, Node.js, Express", "Work Experience", "Project Name: Shop", "Technologies: React, Node.js", "Built the storefront.",
              "Project Name: Admin", "Technologies: React", "Built the admin panel."):
        d.add_paragraph(t)
    b = io.BytesIO()
    d.save(b)
    up = client.post(f"{API}/resumes/upload", headers=reviewer, files={"file": ("gap.docx", b.getvalue(), "application/octet-stream")}).json()
    jd = client.post(f"{API}/jd/analyze", headers=reviewer, json={"text": "Agentic AI Consultant\nRequired: Python, LangGraph, LLM, RAG\nBuild agentic AI workflows with LangGraph."}).json()["id"]
    g = client.get(f"{API}/resumes/{up['id']}/skill-gap?jd_id={jd}", headers=reviewer).json()
    assert {"python", "langgraph"} <= {x.lower() for x in g["missing_required"]} and [r["title"] for r in g["roles"]] == ["Shop", "Admin"] and g["jd_title"]
    assert client.get(f"{API}/resumes/{up['id']}/skill-gap?jd_id={jd}", headers=employee).status_code == 404


def test_core_stack_role_and_same_family_swap():
    from app.modules.resumes import matching, stack

    jd = matching.analyze_jd("Python Backend Developer" + chr(10) + "Required: Python, FastAPI, Pydantic, SQLAlchemy, Alembic, pytest, PostgreSQL")
    assert jd["required_skills"] == ["python", "fastapi", "postgresql"]  # supporting libraries dropped
    assert stack.role_title(["python", "fastapi"], "Python Backend Developer") == "Backend Developer"
    assert stack.role_title(["react", "typescript", "llm"], "") == "GenAI Frontend Developer"
    assert stack.role_title(["python", "machine learning", "scikit-learn"], "") == "AI Engineer"
    assert stack.swap_in("Backend: Node.js, Express, REST", "Python") == "Backend: Python, Express, REST"  # replaced, not added
    assert stack.swap_in("Databases: MongoDB", "PostgreSQL") == "Databases: PostgreSQL"
    assert stack.swap_in("AI Profile: RAG", "LangGraph") == "AI Profile: RAG, LangGraph"  # no same-family item: appended
