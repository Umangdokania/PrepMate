"""Grade a read-only query in disposable SQLite databases. Return only the public rows."""
import json
import resource
import sqlite3
import sys
import time
from contextlib import closing

SCHEMA = """
CREATE TABLE teams(id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE applications(id INTEGER PRIMARY KEY, team_id INTEGER, stage TEXT);
"""
REFERENCE = """
SELECT t.name, COUNT(a.id) FROM teams t
LEFT JOIN applications a ON t.id = a.team_id
GROUP BY t.id ORDER BY t.name
"""
REFERENCES = {
    "teams": REFERENCE,
    "empty": "SELECT name FROM teams t WHERE NOT EXISTS (SELECT 1 FROM applications WHERE team_id=t.id) ORDER BY name",
    "offers": "SELECT name, coalesce(round(100.0*avg(stage='Offer'),1),0) FROM teams t LEFT JOIN applications a ON t.id=a.team_id GROUP BY t.id ORDER BY name",
    "latest": "SELECT name,a.id,stage FROM teams t JOIN applications a ON t.id=a.team_id WHERE a.id=(SELECT max(id) FROM applications WHERE team_id=t.id) ORDER BY name",
    "ranking": "SELECT name,count(a.id),dense_rank() OVER(ORDER BY count(a.id) DESC) FROM teams t LEFT JOIN applications a ON a.team_id=t.id GROUP BY t.id ORDER BY 3,name"
}
FIXTURES = [
    ([(1, "Design"), (2, "Engineering"), (3, "Operations")],
     [(1, 2, "Interview"), (2, 1, "Applied"), (3, 2, "Offer")]),
    ([(12, "Support"), (9, "Sales")], []),
    ([(90, "Research"), (14, "Analytics")],
     [(8, 14, "Applied"), (5, 14, "Applied"), (4, 14, "Offer")]),
    ([(1,"Zeta"),(2,"Alpha"),(3,"Beta"),(4,"Delta")],
     [(10,1,"Offer"),(2,1,"Interview"),(6,2,"Offer"),(7,2,"Offer"),(9,3,"Applied")]),
]
ALLOWED = {sqlite3.SQLITE_READ, sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}
FUNCTIONS = set("count sum min max avg lower upper length coalesce round abs row_number rank dense_rank date substr total nullif ifnull lag lead".split())


def authorize(action, first, second, database, trigger):
    if action not in ALLOWED or (action == sqlite3.SQLITE_FUNCTION and (second or "").lower() not in FUNCTIONS):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def run_case(query, fixture, deadline, reference):
    with closing(sqlite3.connect(":memory:")) as db:
        db.executescript(SCHEMA)
        db.executemany("INSERT INTO teams VALUES (?,?)", fixture[0])
        db.executemany("INSERT INTO applications VALUES (?,?,?)", fixture[1])
        expected = db.execute(reference).fetchall() if reference else None
        db.executescript("PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;")
        db.set_authorizer(authorize)
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 64000)
        db.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 12000)
        db.setlimit(sqlite3.SQLITE_LIMIT_COLUMN, 32)
        db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 64)
        db.set_progress_handler(lambda: int(time.monotonic() > deadline), 400)
        cursor = db.execute(query)
        rows = cursor.fetchmany(101)
        return {
            "columns": [column[0] for column in cursor.description],
            "rows": rows[:100], "truncated": len(rows) > 100, "passed": rows == expected,
        }


def main():
    resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
    if sys.platform.startswith("linux"):
        resource.setrlimit(resource.RLIMIT_AS, (134217728, 134217728))
    try:
        payload = json.load(sys.stdin)
        source = payload["source"]
        reference = REFERENCES.get(payload.get("challenge","teams"))
        live = payload.get("challenge") == "live"
        if not reference and not live:
            raise ValueError("Unknown challenge")
        deadline = time.monotonic() + 0.75
        result = run_case(source, FIXTURES[0], deadline, reference)
        if live:
            result.pop("passed")
        elif result["passed"]:
            for fixture in FIXTURES[1:]:
                try:
                    passed = run_case(source, fixture, deadline, reference)["passed"]
                except (sqlite3.Error, TypeError, ValueError):
                    passed = False
                if not passed:
                    result["passed"] = False
                    break
        print(json.dumps(result))
    except (sqlite3.Error, TypeError, ValueError) as error:
        print(json.dumps({"error": str(error), "passed": False}))


if __name__ == "__main__":
    main()
