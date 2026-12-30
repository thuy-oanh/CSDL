import threading, time
from src import eduhub_core as core

barrier = threading.Barrier(2)
check = core.pg.check_duplicate_sha256
def check_then_wait(sha):
    r = check(sha)
    barrier.wait(timeout=30)
    return r
core.pg.check_duplicate_sha256 = check_then_wait

data = f"EDUHUB race test {time.time()}".encode()
results = []
def run():
    results.append(core.upload_resource(data, "race_test.txt", "K1", "Physics"))

def counts():
    c = core.system_counts()
    return {k: c[k].get("count") for k in ("postgres", "minio", "mongo")}

print("BEFORE:", counts())
threads = [threading.Thread(target=run) for _ in range(2)]
for t in threads: t.start()
for t in threads: t.join()
for i, r in enumerate(results, 1):
    print(f"\nUPLOAD {i}: {r.status} | {r.resource_id}\n  {r.message}")
    print("  rollback :", [(x["system"], x["ok"]) for x in r.rollback])
    print("  leftovers:", r.leftovers)
print("\nAFTER :", counts())
for r in results:
    if r.status == "created":
        print("CLEANUP:", core.delete_resource(r.resource_id).status, counts())
