"""In kế hoạch của các truy vấn viết giống hệt truy vấn trong mã nguồn EduHub."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from src import mongo_service as mongo, pg_service as pg

db = mongo.get_db()
d = mongo.get_collection().find_one({"departmentId": "K1", "courseId": "Physics"})


def walk(n, st, ix):
    if isinstance(n, dict):
        if isinstance(n.get("stage"), str):
            st.append(n["stage"])
        if isinstance(n.get("indexName"), str):
            ix.append(n["indexName"])
        for v in n.values():
            walk(v, st, ix)
    elif isinstance(n, list):
        for v in n:
            walk(v, st, ix)


def mongo_show(title, flt, **extra):
    r = db.command("explain", {"find": mongo.MONGO_COLLECTION, "filter": flt, **extra},
                   verbosity="executionStats")
    plan = r["queryPlanner"]["winningPlan"]
    st, ix = [], []
    walk(plan, st, ix)
    e = r["executionStats"]
    print(f"[Mongo] {title}")
    print("  stage :", " > ".join(dict.fromkeys(st)))
    print("  index :", ", ".join(dict.fromkeys(ix)) or "(none)")
    print("  shards:", ", ".join(s["shardName"] for s in plan.get("shards", [])),
          "| returned:", e["nReturned"], "| docsExamined:", e["totalDocsExamined"])


def pg_show(title, sql, params=()):
    with pg.get_pg_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("EXPLAIN ANALYZE " + sql, params)
            lines = [r[0] for r in cur.fetchall()]
    print(f"[PG] {title}")
    for line in lines:
        if "Scan" in line or line.strip().startswith(("Sort  ", "Execution Time")):
            print("  " + line.split("  (cost")[0].strip())


# 1. Tìm kiếm khi chọn K1 + Physics (giống mongo_service.search_text)
score = {"$meta": "textScore"}
flt = {"departmentId": "K1", "courseId": "Physics",
       "$text": {"$search": '"vạn vật hấp dẫn"', "$language": "none"}}
proj = {f: 1 for f in mongo._SEARCH_FIELDS}
proj.update({"_id": 0, "score": score})
mongo_show("1. SEARCH", flt, projection=proj, sort={"score": score}, limit=500)

ids = [x["resourceId"] for x in mongo.get_collection()
       .find(flt, proj).sort([("score", score)]).limit(500)]
pg_show("2. SEARCH: loc lai theo resourceId",
        "SELECT * FROM resources WHERE department_id = %s AND course_id = %s "
        "AND resource_id = ANY(%s::uuid[]) ORDER BY created_at DESC", ("K1", "Physics", ids))

# 3-4. Lấy theo mã (ứng dụng KHÔNG truyền khoa, môn cho MongoDB)
mongo_show("3. GET BY ID", {"_id": d["_id"]},
           projection={"extractedText": 0, "transcript": 0}, limit=1)
pg_show("4. GET BY ID", "SELECT * FROM resources WHERE resource_id = %s::uuid", (d["_id"],))

# 5-6. Danh sách ở tab Tải file / Xóa
pg_show("5. LIST: Tat ca", "SELECT * FROM resources ORDER BY created_at DESC")
pg_show("6. LIST: du 3 bo loc",
        "SELECT * FROM resources WHERE department_id = %s AND course_id = %s "
        "AND resource_type = %s ORDER BY created_at DESC", ("K1", "Physics", "pdf"))

# 7. Kiểm tra trùng khi tải lên
pg_show("7. CHECK SHA256", "SELECT * FROM resources WHERE sha256 = %s LIMIT 1", (d["sha256"],))
