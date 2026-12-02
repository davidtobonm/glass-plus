# Made-up Claude Code transcripts for the demo screenshots (scripts/demo/run.sh): ~4 months of assistant replies with usage,
# across four projects, main sessions and subagents (reviewer, implementer, explorer).
import json, os, random, sys, uuid, math
from datetime import datetime, timezone, timedelta
H = sys.argv[1]; random.seed(7)
now = datetime.now(timezone.utc)
PROJ = {"acme-web": 1.0, "billing-api": 0.7, "design-system": 0.35, "infra": 0.25}
TITLES = {"acme-web": ["Checkout server actions", "Cart sync bug", "Landing page hero", "Product grid perf"],
          "billing-api": ["Idempotency keys for charges", "Refund webhook retries", "Invoice PDF export"],
          "design-system": ["Spacing tokens 4px scale", "Dark mode for Card"], "infra": ["DB move to new VPC", "CI cache"]}
TYPES = [("main", 1.0), ("implementer", 0.5), ("reviewer", 0.3), ("explorer", 0.25)]
def model(day_ago, kind):
    r = random.random()
    if kind == "explorer": return "claude-haiku-5-5" if r < .8 else "claude-sonnet-5-5"
    if kind == "reviewer": return "claude-sonnet-5-5" if r < .7 else "claude-opus-5-5"
    # Opus grows over time, Fable shows up in the last weeks.
    if day_ago < 20 and r < .15: return "claude-fable-5-2"
    return "claude-opus-5-5" if r < (0.75 if day_ago < 45 else 0.45) else "claude-sonnet-5-5"
def reply(ts, m, cwd, sid):
    return {"type": "assistant", "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%S.000Z"), "cwd": cwd, "sessionId": sid,
            "requestId": "req_" + uuid.uuid4().hex[:20],
            "message": {"id": "msg_" + uuid.uuid4().hex[:20], "model": m, "role": "assistant", "content": [],
                        "usage": {"input_tokens": random.randint(2, 40), "output_tokens": random.randint(150, 3200),
                                  "cache_creation_input_tokens": random.randint(800, 9000),
                                  "cache_creation": {"ephemeral_1h_input_tokens": 0},
                                  "cache_read_input_tokens": random.randint(30000, 190000)}}}
n = 0
for day in range(120, -1, -1):
    d0 = (now - timedelta(days=day)).replace(hour=0, minute=0, second=0, microsecond=0)
    weekday = d0.weekday() < 5
    growth = (0.35 + 0.25 * (1 - day / 120)) if day > 5 else 1.0
    for proj, w in PROJ.items():
        if random.random() > (0.85 if weekday else 0.3) * min(1, w + .3): continue
        cwd = f"{H}/code/{proj}"; folder = f"{H}/.claude/projects/" + cwd.replace("/", "-").replace(".", "-")
        for _ in range(random.randint(1, 3)):
            sid = str(uuid.uuid4()); start = d0 + timedelta(hours=random.choice([9, 10, 11, 14, 15, 16, 17, 21]), minutes=random.randint(0, 59))
            if start > now - timedelta(minutes=5): start = now - timedelta(minutes=random.randint(10, 55))
            os.makedirs(f"{folder}/{sid}/subagents", exist_ok=True)
            title = random.choice(TITLES[proj])
            for kind, kw in TYPES:
                if kind != "main" and random.random() > kw * 1.4: continue
                count = int(random.randint(20, 90) * w * growth * (1 if kind == "main" else .5))
                if kind == "main": path = f"{folder}/{sid}.jsonl"
                else:
                    aid = uuid.uuid4().hex[:17]; path = f"{folder}/{sid}/subagents/agent-a{aid}.jsonl"
                    json.dump({"agentType": kind}, open(path.replace(".jsonl", ".meta.json"), "w"))
                with open(path, "a") as f:
                    if kind == "main": f.write(json.dumps({"type": "ai-title", "sessionId": sid, "aiTitle": title}) + "\n")
                    t = start
                    for _ in range(count):
                        t += timedelta(seconds=random.randint(8, 70))
                        if t > now: break
                        f.write(json.dumps(reply(t, model(day, kind), cwd, sid)) + "\n"); n += 1
print(n, "replies")
