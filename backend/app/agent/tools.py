TOOLS = [
    {
        "name": "save_job_info",
        "description": (
            "Extract and save all structured job information from the screenshot. "
            "Call this first before any other tool."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Job title"},
                "company": {"type": "string", "description": "Company name"},
                "location": {"type": "string", "description": "City, state, remote, hybrid, etc."},
                "salary_min": {"type": "number", "description": "Minimum annual salary (integer)"},
                "salary_max": {"type": "number", "description": "Maximum annual salary (integer)"},
                "salary_currency": {"type": "string", "default": "USD"},
                "description": {"type": "string", "description": "Full job description text"},
                "requirements": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Key skills and requirements as bullet points",
                },
                "deadline": {
                    "type": "string",
                    "description": "Application deadline in ISO 8601 format, if visible",
                },
                "job_url": {"type": "string", "description": "URL of the job posting"},
            },
            "required": ["title", "company"],
        },
    },
    {
        "name": "research_company",
        "description": "Search the web to find key information about the company and role.",
        "input_schema": {
            "type": "object",
            "properties": {
                "company_name": {"type": "string"},
                "role": {"type": "string", "description": "Job title, used to refine search"},
            },
            "required": ["company_name"],
        },
    },
    {
        "name": "create_calendar_reminder",
        "description": "Schedule a follow-up reminder in the user's Google Calendar.",
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Calendar event title"},
                "scheduled_at": {
                    "type": "string",
                    "description": "ISO 8601 datetime for the reminder",
                },
                "description": {"type": "string", "description": "Event notes or talking points"},
                "event_type": {
                    "type": "string",
                    "enum": ["follow_up", "interview", "deadline"],
                },
            },
            "required": ["title", "scheduled_at", "event_type"],
        },
    },
    {
        "name": "draft_cover_letter",
        "description": (
            "Write and save a tailored cover letter. "
            "You MUST include the full cover letter text in the `content` field."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "content": {
                    "type": "string",
                    "description": "The complete, ready-to-send cover letter text",
                },
                "company_talking_points": {
                    "type": "string",
                    "description": "Key company facts woven into the letter",
                },
            },
            "required": ["content"],
        },
    },
]
