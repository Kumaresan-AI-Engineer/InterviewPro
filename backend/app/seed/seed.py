"""Deterministic demo seed. Everything here is SYNTHETIC: fictional client companies and developers,
generic interview content written for the demo. It is flagged in the data (mode=seed-data, fetch_status=seeded)."""

from __future__ import annotations

import logging
import random
from datetime import UTC, date, datetime, timedelta

from ..ai.embeddings import HashEmbedder, get_embedder
from ..core.db import OrgRepo, get_db
from ..core.security import hash_password
from ..core.utils import new_id, slugify
from .question_bank import ALT_PHRASING, BANK

log = logging.getLogger("iip.seed")
DEMO_PASSWORD = "Demo@12345"

COMPANIES = [
    ("Lumen Financial", "Banking & Fintech", "Digital banking and payments platform serving retail and SME customers.", "Mumbai, India", "5,000+", "#4f46e5",
     ["Python", "FastAPI", "SQL", "System Design", "Cloud Computing", "Data Structures and Algorithms"], ["Backend Engineer (Python)", "Senior Python Developer", "Full Stack Developer"]),
    ("Vertex Health", "Healthcare Technology", "Clinical data and diagnostics platform used by hospital networks.", "Bengaluru, India", "1,000-5,000", "#0d9488",
     ["Machine Learning", "Deep Learning", "Python", "MongoDB", "SQL"], ["AI/ML Engineer", "Data Scientist", "Backend Engineer (Python)"]),
    ("Atlas Logistics", "Supply Chain & Logistics", "Fleet, warehouse and last-mile delivery optimisation software.", "Chennai, India", "1,000-5,000", "#d97706",
     ["System Design", "DevOps", "Python", "Data Structures and Algorithms", "SQL", "Cloud Computing"], ["Senior Backend Engineer", "DevOps Engineer", "Backend Engineer (Python)"]),
    ("Nimbus Retail", "E-commerce", "Omnichannel retail marketplace with 20M monthly shoppers.", "Hyderabad, India", "5,000+", "#0284c7",
     ["Django", "SQL", "System Design", "Data Structures and Algorithms", "Cloud Computing", "Python"], ["Django Developer", "Senior Python Developer", "Full Stack Developer"]),
    ("Quanta Telecom", "Telecommunications", "Network operator building AI-assisted customer and network operations.", "Pune, India", "10,000+", "#7c3aed",
     ["LLM", "RAG", "LangChain", "Generative AI", "FastAPI", "Python"], ["GenAI Engineer", "AI/ML Engineer", "Backend Engineer (Python)"]),
    ("Meridian Insurance", "Insurance", "Claims, underwriting and risk analytics for commercial insurers.", "Gurugram, India", "1,000-5,000", "#db2777",
     ["Machine Learning", "SQL", "Python", "Django", "Behavioral"], ["Data Scientist", "Python Developer", "AI/ML Engineer"]),
    ("Solace Energy", "Energy & Utilities", "Smart-grid monitoring and renewable asset management.", "Coimbatore, India", "500-1,000", "#059669",
     ["DevOps", "Cloud Computing", "MongoDB", "Python", "Data Structures and Algorithms"], ["DevOps Engineer", "Cloud Engineer", "Backend Engineer (Python)"]),
    ("Aurora Mobility", "Automotive & EV", "Connected-vehicle and autonomous driving software stack.", "Kochi, India", "1,000-5,000", "#475569",
     ["Deep Learning", "Machine Learning", "LangGraph", "LangChain", "System Design", "Python"], ["AI/ML Engineer", "GenAI Engineer", "Senior Backend Engineer"]),
]

DEVELOPERS = [
    ("Priya Nair", "Backend Engineer", 4.5, ["Python", "FastAPI", "PostgreSQL", "Docker"], "Kochi", "#6366f1"),
    ("Rohan Iyer", "Senior Software Engineer", 7, ["Python", "Django", "System Design", "AWS"], "Chennai", "#0ea5e9"),
    ("Ananya Rao", "Engineering Manager", 11, ["Python", "System Design", "Hiring", "Cloud"], "Bengaluru", "#8b5cf6"),
    ("Karthik Subramanian", "AI/ML Engineer", 5, ["PyTorch", "LLMs", "RAG", "LangChain"], "Chennai", "#14b8a6"),
    ("Meera Krishnan", "Data Scientist", 3.5, ["Machine Learning", "SQL", "Python", "XGBoost"], "Bengaluru", "#ec4899"),
    ("Arjun Patel", "Full Stack Developer", 4, ["React", "Django", "PostgreSQL", "TypeScript"], "Ahmedabad", "#f59e0b"),
    ("Sneha Reddy", "GenAI Engineer", 3, ["LangGraph", "LangChain", "RAG", "FastAPI"], "Hyderabad", "#6366f1"),
    ("Vikram Singh", "DevOps Engineer", 6, ["Kubernetes", "Terraform", "AWS", "CI/CD"], "Pune", "#10b981"),
    ("Divya Menon", "Python Developer", 2.5, ["Python", "Flask", "MongoDB", "Redis"], "Kochi", "#f97316"),
    ("Aditya Sharma", "Senior Backend Engineer", 8, ["Python", "Kafka", "System Design", "PostgreSQL"], "Gurugram", "#0284c7"),
    ("Neha Gupta", "AI/ML Engineer", 4, ["Deep Learning", "PyTorch", "MLOps", "Python"], "Noida", "#db2777"),
    ("Rahul Verma", "Cloud Engineer", 5.5, ["AWS", "Azure", "Terraform", "Python"], "Pune", "#475569"),
    ("Ishita Banerjee", "Software Engineer", 1.5, ["Python", "Django", "SQL", "REST APIs"], "Kolkata", "#8b5cf6"),
    ("Sanjay Kumar", "Tech Lead", 10, ["Python", "FastAPI", "MongoDB", "System Design"], "Coimbatore", "#059669"),
    ("Lakshmi Narayanan", "Data Engineer", 4.5, ["SQL", "Spark", "Airflow", "Python"], "Chennai", "#d97706"),
]
ACCOUNTS = {0: ("employee", "priya.nair"), 1: ("reviewer", "rohan.iyer"), 2: ("admin", "ananya.rao"), 3: ("employee", "karthik.s"), 4: ("employee", "meera.k"), 5: ("employee", "arjun.patel")}
ROUND_PLANS = [
    [("Technical Screening", "Screening"), ("Technical Deep Dive", "Technical"), ("Coding Round", "Coding")],
    [("Technical Round 1", "Technical"), ("System Design", "System Design"), ("Managerial Round", "Managerial")],
    [("Telephonic Screening", "Screening"), ("Machine Coding", "Coding"), ("Technical Round 2", "Technical"), ("HR Discussion", "HR")],
    [("Technical Round", "Technical"), ("Coding Round", "Coding")],
    [("Technical Screening", "Screening"), ("System Design", "System Design"), ("Hiring Manager", "Managerial")],
]
STATUSES = ["selected"] * 9 + ["rejected"] * 5 + ["in_progress", "pending", "pending", "offer_declined"]
LEVELS = {0: "Fresher (0-1 yrs)", 2: "Junior (1-3 yrs)", 4: "Mid (3-5 yrs)", 6: "Senior (5-8 yrs)", 9: "Lead (8+ yrs)"}


def _level(years: float) -> str:
    return LEVELS[max(k for k in LEVELS if years >= k)]


def _dt(d: date, add_days: int = 1) -> datetime:
    return datetime(d.year, d.month, d.day, 10, 30, tzinfo=UTC) + timedelta(days=add_days)


async def seed_if_empty() -> bool:
    db = get_db()
    if await db["organizations"].count_documents({}) > 0:
        return False
    await seed()
    return True


async def seed() -> None:
    rng = random.Random(42)
    db = get_db()
    today = date.today()
    try:
        embedder = get_embedder()
        await embedder.embed(["warmup"])
    except Exception:  # noqa: BLE001
        embedder = HashEmbedder()
    org_id = new_id()
    await db["organizations"].insert_one({"_id": org_id, "name": "Northwind Technologies", "slug": "northwind", "created_at": datetime.now(UTC)})
    R = lambda n: OrgRepo(n, org_id, db)  # noqa: E731

    # ---- companies
    companies = []
    for name, industry, desc, hq, size, color, topics, roles in COMPANIES:
        c = await R("client_companies").insert({"name": name, "slug": slugify(name), "industry": industry, "description": desc, "headquarters": hq, "size": size, "color": color,
                                                "website": f"https://www.{slugify(name).replace('-', '')}.example", "topics": topics, "roles": roles})
        companies.append(c)

    # ---- developers + user accounts
    pw = hash_password(DEMO_PASSWORD)
    devs: list[dict] = []
    for i, (name, desig, yrs, skills, loc, color) in enumerate(DEVELOPERS):
        d = await R("developer_profiles").insert({"name": name, "designation": desig, "experience_years": yrs, "skills": skills, "location": loc, "avatar_color": color,
                                                  "bio": f"{desig} with {yrs:g} years of experience. Focus areas: {', '.join(skills[:3])}.", "email": None})
        devs.append(d)
        if i in ACCOUNTS:
            role, handle = ACCOUNTS[i]
            u = await R("users").insert({"email": f"{handle}@northwind.example", "name": name, "password_hash": pw, "role": role, "is_active": True, "avatar_color": color,
                                         "designation": desig, "developer_id": d["_id"], "auth_provider": "password"})
            await R("developer_profiles").update(d["_id"], {"user_id": u["_id"], "email": u["email"]})
    users = {x["developer_id"]: x for x in await R("users").find()}

    # ---- canonical questions (one per bank entry) with embeddings
    texts = [b[3] for b in BANK]
    vecs = await embedder.embed(texts)
    canon_ids = [new_id() for _ in BANK]
    await R("canonical_questions").insert_many([{"_id": cid, "text": b[3], "topic": b[0], "difficulty": b[1], "embedding": v, "embedding_model": embedder.name} for cid, b, v in zip(canon_ids, BANK, vecs, strict=False)])
    by_topic: dict[str, list[int]] = {}
    for i, b in enumerate(BANK):
        by_topic.setdefault(b[0], []).append(i)
    alt_vecs = {t: v for t, v in zip(ALT_PHRASING.values(), await embedder.embed(list(ALT_PHRASING.values())), strict=False)}

    # ---- sessions plan: 2-3 attempts per developer, some repeat attempts at the same client
    plan: list[tuple[int, int]] = []
    for di in range(len(devs)):
        picks = rng.sample(range(len(companies)), rng.choice([2, 2, 3]))
        plan += [(di, c) for c in picks]
        if di in (0, 3, 6, 9, 11):  # second attempt at an earlier client
            plan.append((di, picks[0]))
    rows = []
    for di, ci in plan:
        rows.append((today - timedelta(days=rng.randint(6, 330)), di, ci))
    rows.sort()  # chronological so attempt numbers and "first occurrence" are consistent
    attempts: dict[tuple[int, int], int] = {}
    questions: list[dict] = []
    first_seen: set[str] = set()
    for sdate, di, ci in rows:
        dev, comp = devs[di], companies[ci]
        attempts[(di, ci)] = attempts.get((di, ci), 0) + 1
        status = rng.choice(STATUSES)
        role_pool = comp["roles"]
        role = role_pool[(di + ci) % len(role_pool)]
        rplan = rng.choice(ROUND_PLANS)
        sess = await R("interview_sessions").insert({
            "company_id": comp["_id"], "developer_id": dev["_id"], "owner_user_id": (users.get(dev["_id"]) or {}).get("_id"), "attempt_number": attempts[(di, ci)], "job_role": role,
            "interview_date": sdate.isoformat(), "experience_level": _level(DEVELOPERS[di][2]), "status": status, "rounds_count": len(rplan), "published_count": 0, "question_count": 0,
            "extraction_status": "published", "created_at": _dt(sdate, 2),
        })
        kind = rng.choice(["chatgpt_link", "chatgpt_link", "paste", "file"])
        src = await R("conversation_sources").insert({
            "session_id": sess["_id"], "submitter_id": sess["owner_user_id"], "kind": kind, "url": f"https://chatgpt.com/share/{new_id()[:8]}-demo" if kind == "chatgpt_link" else None,
            "filename": "interview-notes.txt" if kind == "file" else None, "raw_text": "", "fetch_status": "seeded", "is_demo": True, "created_at": _dt(sdate, 2),
        })
        await R("interview_sessions").update(sess["_id"], {"source_id": src["_id"]})
        topics = comp["topics"]
        used: set[int] = set()
        pub = 0
        for rn, (rname, rtype) in enumerate(rplan, 1):
            await R("interview_rounds").insert({"session_id": sess["_id"], "company_id": comp["_id"], "developer_id": dev["_id"], "round_number": rn, "name": rname, "type": rtype, "source": "seed", "created_at": _dt(sdate, 2)})
            if rtype in ("Managerial", "HR"):
                pool_topics, n = ["Behavioral"], rng.choice([2, 3])
            elif rtype == "System Design":
                pool_topics, n = ["System Design"] + [t for t in topics if t in ("Cloud Computing", "DevOps")], rng.choice([2, 3])
            elif rtype == "Coding":
                pool_topics, n = ["Data Structures and Algorithms", "SQL"], rng.choice([2, 3])
            else:
                pool_topics, n = [t for t in topics if t not in ("System Design", "Behavioral", "Data Structures and Algorithms")] or topics, rng.choice([3, 4, 4])
            cands = [i for t in pool_topics for i in by_topic.get(t, []) if i not in used]
            rng.shuffle(cands)
            for num, qi in enumerate(cands[:n], 1):
                used.add(qi)
                topic, diff, coding, qtext, orig, imp = BANK[qi]
                alt = ALT_PHRASING.get(qtext)
                use_alt = bool(alt) and rng.random() < 0.35
                text = alt if use_alt else qtext
                vec = alt_vecs[alt] if use_alt else vecs[qi]
                first = canon_ids[qi] not in first_seen
                first_seen.add(canon_ids[qi])
                questions.append({
                    "session_id": sess["_id"], "company_id": comp["_id"], "developer_id": dev["_id"], "round_id": None, "round_number": rn, "round_name": rname, "round_type": rtype, "number": num,
                    "question_text": text, "original_answer": orig, "improved_answer": imp, "topic": topic, "difficulty": diff, "kind": "reported", "is_coding": coding,
                    "follow_ups": [], "confidence": round(rng.uniform(0.78, 0.97), 2), "review_status": "published", "is_duplicate": not first, "similarity": None if first else round(rng.uniform(0.86, 0.98), 2),
                    "canonical_id": canon_ids[qi], "source_ref": {"turn_index": rng.randint(0, 12), "excerpt": text[:100]}, "job_role": role, "interview_date": sess["interview_date"],
                    "source_id": src["_id"], "submitted_by": sess["owner_user_id"], "embedding": vec, "embedding_model": embedder.name, "extraction_mode": "seed-data", "created_at": _dt(sdate, 3),
                })
                pub += 1
        await R("interview_sessions").update(sess["_id"], {"published_count": pub, "question_count": pub})
        job = await R("extraction_jobs").insert({
            "session_id": sess["_id"], "source_id": src["_id"], "company_id": comp["_id"], "developer_id": dev["_id"], "created_by": sess["owner_user_id"], "status": "completed", "stage": "completed",
            "progress": 100, "mode": "seed-data", "ai_disclosure": "Seed data for demonstration - not produced by an AI run.", "method": kind, "stats": {"total_questions": pub, "rounds": len(rplan)}, "created_at": _dt(sdate, 2),
        })
        for q in questions:
            if q["session_id"] == sess["_id"]:
                q.setdefault("job_id", job["_id"])
    await R("interview_questions").insert_many(questions)
    published_total = len(questions)

    # ---- one pending submission awaiting review (so the review journey has data on first launch)
    priya, quanta = devs[0], next(c for c in companies if c["name"] == "Quanta Telecom")
    sd = today - timedelta(days=4)
    sess = await R("interview_sessions").insert({
        "company_id": quanta["_id"], "developer_id": priya["_id"], "owner_user_id": users[priya["_id"]]["_id"], "attempt_number": 1, "job_role": "GenAI Engineer", "interview_date": sd.isoformat(),
        "experience_level": "Mid (3-5 yrs)", "status": "pending", "rounds_count": 2, "published_count": 0, "question_count": 0, "extraction_status": "needs_review", "created_at": _dt(sd, 1),
    })
    src = await R("conversation_sources").insert({"session_id": sess["_id"], "submitter_id": users[priya["_id"]]["_id"], "kind": "paste", "raw_text": "", "fetch_status": "seeded", "is_demo": True, "created_at": _dt(sd, 1)})
    await R("interview_sessions").update(sess["_id"], {"source_id": src["_id"]})
    job = await R("extraction_jobs").insert({
        "session_id": sess["_id"], "source_id": src["_id"], "company_id": quanta["_id"], "developer_id": priya["_id"], "created_by": users[priya["_id"]]["_id"], "status": "completed", "stage": "completed",
        "progress": 100, "mode": "seed-data", "requires_review": True, "ai_disclosure": "Seed data for demonstration - not produced by an AI run.", "method": "paste", "created_at": _dt(sd, 1),
        "stages": [{"key": k, "label": lbl, "status": "done"} for k, lbl in [("uploading", "Uploading"), ("reading", "Reading conversation"), ("extracting", "Extracting questions"), ("matching", "Matching answers"),
                                                                           ("classifying", "Classifying topics"), ("duplicates", "Detecting duplicates"), ("validating", "Validating results"), ("completed", "Completed")]],
    })
    pend_pick = [(topic_i, rn) for topic_i, rn in [(by_topic["LLM"][0], 1), (by_topic["RAG"][1], 1), (by_topic["LangChain"][1], 1), (by_topic["FastAPI"][3], 2), (by_topic["Generative AI"][1], 2), (by_topic["RAG"][4], 2)]]
    pend_docs = []
    for n, (qi, rn) in enumerate(pend_pick, 1):
        topic, diff, coding, qtext, orig, imp = BANK[qi]
        low = n in (3, 5)
        pend_docs.append({
            "session_id": sess["_id"], "company_id": quanta["_id"], "developer_id": priya["_id"], "round_number": rn, "round_name": "Technical Screening" if rn == 1 else "Technical Deep Dive", "round_type": "Screening" if rn == 1 else "Technical",
            "number": n if rn == 1 else n - 3 + (1 if n > 3 else 0), "question_text": qtext, "original_answer": orig if not low else None, "improved_answer": imp, "topic": topic, "difficulty": diff, "kind": "reported",
            "is_coding": coding, "follow_ups": [], "confidence": 0.52 if low else round(0.84 + n * 0.015, 2), "review_flags": ["low_confidence"] if low else [], "review_status": "needs_review" if low else "pending",
            "is_duplicate": True, "similarity": 0.91, "canonical_id": canon_ids[qi], "source_ref": {"turn_index": n, "excerpt": qtext[:100]}, "job_role": "GenAI Engineer", "interview_date": sess["interview_date"],
            "source_id": src["_id"], "job_id": job["_id"], "submitted_by": users[priya["_id"]]["_id"], "embedding": vecs[qi], "embedding_model": embedder.name, "extraction_mode": "seed-data", "created_at": _dt(sd, 1),
        })
    practice = by_topic["MongoDB"][1]
    pend_docs.append({**pend_docs[0], "round_number": 2, "round_name": "Technical Deep Dive", "round_type": "Technical", "number": 4, "question_text": BANK[practice][3], "original_answer": None,
                      "improved_answer": BANK[practice][5], "topic": "MongoDB", "difficulty": BANK[practice][1], "kind": "practice", "confidence": 0.4, "review_flags": [], "review_status": "pending", "canonical_id": canon_ids[practice], "embedding": vecs[practice]})
    for d in pend_docs:
        d.pop("_id", None)
    await R("interview_questions").insert_many(pend_docs)
    for rn, nm, tp in [(1, "Technical Screening", "Screening"), (2, "Technical Deep Dive", "Technical")]:
        await R("interview_rounds").insert({"session_id": sess["_id"], "company_id": quanta["_id"], "developer_id": priya["_id"], "round_number": rn, "name": nm, "type": tp, "source": "seed"})
    await R("interview_sessions").update(sess["_id"], {"question_count": len(pend_docs)})
    await R("extraction_jobs").update(job["_id"], {"stats": {"total_questions": len(pend_docs), "reported": 6, "practice": 1, "rounds": 2, "duplicates": 6, "needs_review": 2, "topics": sorted({d["topic"] for d in pend_docs})}})

    # ---- tags, bookmarks, progress, audit
    await R("question_tags").insert_many([{"name": t, "slug": slugify(t), "count": len(ix)} for t, ix in by_topic.items()])
    me = users[priya["_id"]]
    pub_q = [q for q in await R("interview_questions").find({"review_status": "published"}, projection={"embedding": 0})]
    for q in rng.sample(pub_q, 6):
        await R("bookmarks").insert({"user_id": me["_id"], "question_id": q["_id"], "company_id": q["company_id"]})
    for q in rng.sample([q for q in pub_q if q["company_id"] == quanta["_id"]], 7):
        await R("preparation_progress").insert({"user_id": me["_id"], "question_id": q["_id"], "company_id": q["company_id"], "topic": q["topic"], "completed": True,
                                                "note": "Revise the production trade-offs and add one example." if rng.random() < 0.3 else None})
    for i, (action, ent, meta, ago, who) in enumerate([
        ("submission.created", "extraction_job", {"company": "Quanta Telecom", "method": "paste"}, 4, priya), ("submission.published", "extraction_job", {"count": 11, "company": "Atlas Logistics"}, 9, devs[1]),
        ("company.created", "company", {"name": "Aurora Mobility"}, 21, devs[2]), ("submission.published", "extraction_job", {"count": 9, "company": "Nimbus Retail"}, 28, devs[1]),
        ("question.publish", "question", {"company": "Lumen Financial"}, 33, devs[1]),
    ]):
        await R("audit_logs").insert({"actor_id": (users.get(who["_id"]) or {}).get("_id"), "actor_name": who["name"], "action": action, "entity": ent, "entity_id": job["_id"] if ent == "extraction_job" else None,
                                      "meta": meta, "created_at": datetime.now(UTC) - timedelta(days=ago, hours=i)})
    log.info("Seeded demo data: %d companies, %d developers, %d sessions, %d published questions", len(companies), len(devs), len(rows) + 1, published_total)
