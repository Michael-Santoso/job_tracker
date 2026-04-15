"""
Standalone test for the agent orchestrator.
Run from backend/ with: python test_agent.py

Tests:
  1. JSON helper with all the problematic LLM outputs we've seen
  2. _extract_job_info against real Ollama with a sample job text
  3. Full run_job_agent against real DB (uses the user_id from logs)
"""
import asyncio
import logging
import sys
import uuid
import os

# Must be set before any app imports so settings loads correctly
os.chdir(os.path.dirname(__file__))

logging.basicConfig(level=logging.DEBUG, format="%(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
logging.getLogger("openai").setLevel(logging.WARNING)
logger = logging.getLogger("test_agent")

# ── 1. Unit-test JSON helpers ─────────────────────────────────────────────────

def test_json_helpers():
    from app.agent.orchestrator import _extract_first_json_object, _fix_json

    cases = [
        # Python None literal
        ('{"name": "save_job_info", "parameters": {"title": "Engineer", "salary_min": None}}',
         "Python None"),
        # Trailing comma
        ('{"title": "Engineer", "company": "TikTok",}',
         "Trailing comma"),
        # JS line comment with URL
        ('{"title": "Eng", "job_url": "https://linkedin.com/jobs/123", // comment\n"company": "Sea"}',
         "// comment with URL"),
        # Literal newline inside string
        ('{"title": "Eng", "description": "line1\nline2", "company": "Sea"}',
         "Literal newline in string"),
        # Unquoted value (deadline free text) — should parse without deadline
        (
            '{"title": "Engineer", "company": "TikTok", "deadline": null}',
            "null deadline"
        ),
        # Wrapped in markdown + prose
        (
            '**Step 1**\n```json\n{"name": "save_job_info", "parameters": {"title": "SWE", "company": "Google"}}\n```\n**Step 2**\n{"name": "research_company", "parameters": {"company_name": "Google"}}',
            "Markdown wrapped"
        ),
        # Brace inside string value
        (
            '{"title": "Backend {Engineer}", "company": "Sea"}',
            "Brace inside string"
        ),
    ]

    all_passed = True
    for raw, label in cases:
        result = _extract_first_json_object(raw)
        ok = result is not None
        status = "PASS" if ok else "FAIL"
        if not ok:
            all_passed = False
        logger.info("[%s] %s — got: %s", status, label, result)

    return all_passed


# ── 2. Test _extract_job_info against real Ollama ────────────────────────────

SAMPLE_JOBS = [
    (
        """
**Job Title:** Backend Software Engineer Intern (Global LIVE Money Platform) - 2026 Start
**Company:** TikTok
**Location:** Singapore, Singapore (On-site)
**Description:**
- Build and optimize real-time, high-performance distributed infrastructure for live streaming
- Collaborate with product managers to deliver the best live streaming experience
**Requirements:**
- Currently pursuing a degree in Computer Science or related field
- Proficient in Go, Python, Java, or C++
**Deadline:** Not specified (rolling basis)
""",
        "https://www.linkedin.com/jobs/view/4274321534",
        "TikTok intern",
    ),
    (
        """
**Job Title:** Software Engineer, Money as a Service
**Company:** Stripe
**Location:** Singapore, Singapore (Hybrid)
**Salary Range:** S$180,000 - S$270,000 per annum
**Description:**
We're looking for Backend Engineers who want to make an impact on managing money at a global scale.
You'll extend our Global Payouts and Treasury Network to ensure both large enterprises and SMB's in APAC can use Stripe.
**Requirements:**
- 5-12+ years of industry software engineering experience
- Strong coding skills in any programming language
- Experience with large-scale financial tracking systems
- Good understanding of cloud-based services (gRPC, GraphQL, Docker/Kubernetes, AWS)
**Deadline:** Not specified
""",
        "https://www.linkedin.com/jobs/view/4365258486",
        "Stripe (salary + apostrophes)",
    ),
    (
        """
**Job Title:** Back-end Developer (part of Binance Accelerator Program - Backend（Java）)
**Company:** Binance
**Location:** Singapore, remotely
**Description:**
- Participate in requirement discussions and code reviews.
- Design, develop, and maintain backend components.
- Build and optimize services based on REST APIs.
**Requirements:**
- Proficient in Java (preferred) or Python
- Familiar with web services, REST APIs, Linux, and MySQL
**Deadline:** Not specified
""",
        "https://www.linkedin.com/jobs/view/4320473726",
        "Binance (fullwidth chars（Java）)",
    ),
    (
        """
**Job Title:** Cloud Reliability Engineering Internship (Shenzhen)
**Company:** Tencent
**Location:** Shenzhen / Beijing / Shanghai (China, team placement dependent)
**Description:**
Gain first-hand experience in backend engineering support for large-scale cloud infrastructure.
Work with SRE teams on reliability, monitoring, and incident response.
**Requirements:**
- Pursuing a Bachelor's/Master's in Computer Science, Software Engineering, or related fields
- Able to commit 3 months full-time internship in China
- Expected graduation in 2025 or 2026
- Proficiency in at least one language: Go, Python, Java, C++
- Familiar with Linux, networking basics, and cloud concepts
- Strong problem-solving and communication skills
**Deadline:** Not specified (actively reviewing applicants)
""",
        "https://www.linkedin.com/jobs/view/4365258487",
        "Tencent (long requirements, China location)",
    ),
    (
        """
**Job Title:** Software Engineering Internship, Behaviors (nuScenes)
**Company:** Motional
**Location:** Singapore, Singapore (Hybrid)
**Description:**
- Develop and/or enhance features to improve various facets of our products
- Improve usability, documentation, and APIs to support researchers and developers
- Contribute code, documentation, and examples following open-source best practices
**Requirements:**
- Strong programming skills in Python
- Hands-on experience working with open-source large datasets
- Experience with evaluation platforms (e.g. EvalAI, HuggingFace)
- Familiarity with open-source development (Git, pull requests, code reviews)
- Familiarity with machine learning, computer vision, or robotics
- Passionate about contributing to open-source and the AD community
**Deadline:** None specified
""",
        "https://www.linkedin.com/jobs/view/4355796077",
        "Motional (long requirements truncation)",
    ),
]

# Use first job as default for pipeline test
SAMPLE_JOB_TEXT, SAMPLE_URL, _ = SAMPLE_JOBS[0]


async def test_extraction():
    from app.agent.orchestrator import _extract_job_info, _sanitize_job_info, _extract_first_json_object, _fix_json
    from openai import AsyncOpenAI
    from app.config import settings

    logger.info("Testing _extract_job_info against Ollama for all %d sample jobs...", len(SAMPLE_JOBS))
    from openai import AsyncOpenAI
    from app.config import settings
    from app.agent.orchestrator import _extract_first_json_object
    import json as _json

    all_ok = True
    for job_text, job_url, label in SAMPLE_JOBS:
        raw = await _extract_job_info(job_text, job_url)
        ok = bool(raw.get("title") and raw.get("company"))
        status = "PASS" if ok else "FAIL"
        if not ok:
            all_ok = False
            # Show exactly what Ollama returned so we can diagnose
            client = AsyncOpenAI(base_url=settings.ollama_openai_base_url, api_key="ollama")
            prompt = (
                "Extract the job information and return ONLY a JSON object with these exact keys.\n"
                "Use null for any missing field. No comments, no extra text.\n\n"
                '{"title":"","company":"","location":null,"description":null,"requirements":[],'
                '"salary_min":null,"salary_max":null,"salary_currency":null,"deadline":null,"job_url":null}\n\n'
                "IMPORTANT: deadline must be a date like 2025-06-30 or null — never free text.\n\n"
                f"Job posting:\n{job_text[:2500]}"
            )
            resp = await client.chat.completions.create(
                model=settings.ollama_text_model,
                messages=[{"role": "user", "content": prompt}],
                max_tokens=2048,
            )
            full = (resp.choices[0].message.content or "").strip()
            safe = repr(full).encode("ascii", errors="replace").decode("ascii")
            print(f"\n--- FULL RESPONSE for [{label}] ---\n{safe}\n--- END ---\n")
            # Try json.loads directly
            try:
                _json.loads(full)
                print("  json.loads: OK")
            except Exception as e:
                print(f"  json.loads FAILED: {e}")
            # Try brace parser
            obj2 = _extract_first_json_object(full)
            print(f"  _extract_first_json_object: {obj2}")
        logger.info("[%s] %s — title=%r company=%r", status, label, raw.get("title"), raw.get("company"))
    if not all_ok:
        return False

    logger.info("Testing _extract_job_info against Ollama...")

    # First: get the raw Ollama response and inspect it directly
    client = AsyncOpenAI(base_url=settings.ollama_openai_base_url, api_key="ollama")
    prompt = (
        "Extract the job information and return ONLY a JSON object with these exact keys.\n"
        "Use null for any missing field. No comments, no extra text.\n\n"
        '{"title":"","company":"","location":null,"description":null,'
        '"requirements":[],"salary_min":null,"salary_max":null,'
        '"salary_currency":null,"deadline":null,"job_url":null}\n\n'
        "IMPORTANT: deadline must be a date like 2025-06-30 or null — never free text.\n\n"
        f"Job posting:\n{SAMPLE_JOB_TEXT[:4000]}"
    )
    resp = await client.chat.completions.create(
        model=settings.ollama_text_model,
        messages=[{"role": "user", "content": prompt}],
    )
    content = resp.choices[0].message.content or ""
    logger.info("FULL Ollama response (%d chars):\n%s", len(content), content)

    # Try json.loads directly
    try:
        import json
        direct = json.loads(content.strip())
        logger.info("Direct json.loads succeeded: %s", direct)
    except Exception as e:
        logger.warning("Direct json.loads failed: %s", e)

    # Try _fix_json then json.loads
    try:
        fixed = _fix_json(content.strip())
        import json
        direct2 = json.loads(fixed)
        logger.info("_fix_json + json.loads succeeded: %s", direct2)
    except Exception as e:
        logger.warning("_fix_json + json.loads failed: %s", e)

    # Try _extract_first_json_object
    result = _extract_first_json_object(content)
    logger.info("_extract_first_json_object result: %s", result)

    try:
        raw = await _extract_job_info(SAMPLE_JOB_TEXT, SAMPLE_URL)
        logger.info("Raw extraction: %s", raw)
        if not raw.get("title") or not raw.get("company"):
            logger.error("FAIL — missing title or company in extraction")
            return False
        info = _sanitize_job_info(raw, SAMPLE_URL)
        logger.info("Sanitized: title=%s company=%s deadline=%s requirements=%s",
                    info.get("title"), info.get("company"),
                    info.get("deadline"), info.get("requirements"))
        logger.info("PASS — extraction succeeded")
        return True
    except Exception as e:
        logger.error("FAIL — extraction raised: %s", e, exc_info=True)
        return False


# ── 3. Full pipeline against real DB ─────────────────────────────────────────

# The user_id visible in earlier logs — replace if yours differs
REAL_USER_ID = uuid.UUID("106cbeb2-71a2-4b7e-82db-a8b502df5201")


async def test_full_pipeline():
    from app.database import AsyncSessionLocal
    from app.agent.orchestrator import run_job_agent

    logger.info("Testing full run_job_agent pipeline...")
    async with AsyncSessionLocal() as db:
        try:
            result = await run_job_agent(
                screenshot_b64="",          # no screenshot — page_text provided
                url=SAMPLE_URL,
                user_id=REAL_USER_ID,
                user_background=None,
                db=db,
                initial_status="saved",
                screenshot_url=None,
                page_text=SAMPLE_JOB_TEXT,  # use DOM text path
            )
            await db.commit()
            logger.info("run_job_agent result: %s", result)
            if result.get("job_id"):
                logger.info("PASS — job saved with id=%s", result["job_id"])
                return True
            else:
                logger.error("FAIL — no job_id in result: %s", result)
                return False
        except Exception as e:
            await db.rollback()
            logger.error("FAIL — pipeline raised: %s", e, exc_info=True)
            return False


async def main():
    print("\n" + "="*60)
    print("TEST 1: JSON helpers (no network needed)")
    print("="*60)
    t1 = test_json_helpers()

    print("\n" + "="*60)
    print("TEST 2: Ollama extraction (requires Ollama running)")
    print("="*60)
    t2 = await test_extraction()

    if t2:
        print("\n" + "="*60)
        print("TEST 3: Full pipeline (requires Ollama + DB)")
        print("="*60)
        t3 = await test_full_pipeline()
    else:
        logger.warning("Skipping TEST 3 — extraction failed")
        t3 = False

    print("\n" + "="*60)
    print(f"RESULTS: helpers={'PASS' if t1 else 'FAIL'}  extraction={'PASS' if t2 else 'FAIL'}  pipeline={'PASS' if t3 else 'FAIL'}")
    print("="*60)
    sys.exit(0 if (t1 and t2 and t3) else 1)


if __name__ == "__main__":
    asyncio.run(main())
