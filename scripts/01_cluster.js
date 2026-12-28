// 01_cluster.js - Khoi tao MongoDB Sharded Cluster & Zone K1/K2 cho EduHub (cuoi ky)
const E = db.getSiblingDB('eduhub');
const cfgdb = db.getSiblingDB('config');

const criticalErrors = [];

function step(label, fn) {
  try {
    const r = fn();
    print('[OK]   ' + label);
    return r;
  } catch (e) {
    const msg = e.message || '';
    const ignorable = [
      'already exists',
      'already sharded',
      'already initialized',
      'already in target zone',
      'is already a shard'
    ];
    const canIgnore = ignorable.some(errText => msg.toLowerCase().includes(errText.toLowerCase()));
    if (canIgnore) {
      print('[SKIP] ' + label + ' (Da ton tai hoac da cau hinh truoc do)');
    } else {
      print('[ERROR] ' + label + ' -> ' + msg);
      criticalErrors.push(label + ': ' + msg);
    }
  }
}

// =====================================================
// 1. THEM SHARD + GAN ZONE (K1 -> rsA, K2 -> rsB)
// =====================================================
step('addShard rsA', () => sh.addShard('rsA/siteA:27017'));
step('addShard rsB', () => sh.addShard('rsB/siteB:27017'));
step('zone K1 -> rsA', () => sh.addShardToZone('rsA', 'K1'));
step('zone K2 -> rsB', () => sh.addShardToZone('rsB', 'K2'));

// =====================================================
// 2. BAT SHARDING CHO DATABASE eduhub (Primary Shard = rsA)
// =====================================================
step('enableSharding eduhub (primary rsA)', () => sh.enableSharding('eduhub', 'rsA'));

// =====================================================
// 3. TAO COLLECTION CHINH THUC learning_resources KEM VALIDATOR
// =====================================================
const UUID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const learningResourcesValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      '_id', 'resourceId', 'departmentId', 'courseId', 'resourceType', 'title',
      'fileName', 'objectKey', 'sha256', 'fileSize', 'extractedText', 'createdAt'
    ],
    properties: {
      _id: { bsonType: 'string', pattern: UUID_PATTERN },
      resourceId: { bsonType: 'string', pattern: UUID_PATTERN },
      departmentId: { enum: ['K1', 'K2'] },
      courseId: { bsonType: 'string', minLength: 1 },
      resourceType: { bsonType: 'string', minLength: 1 },
      sha256: { bsonType: 'string', pattern: '^[0-9a-f]{64}$' },
      fileSize: { bsonType: ['int', 'long'], minimum: 0 },
      extractedText: { bsonType: 'string', maxLength: 200000 },
      tags: { bsonType: 'array', items: { bsonType: 'string' } },
      createdAt: { bsonType: 'date' }
    }
  }
};

step('collection learning_resources', () => {
  if (E.getCollectionNames().includes('learning_resources')) {
    return E.runCommand({
      collMod: 'learning_resources',
      validator: learningResourcesValidator,
      validationLevel: 'strict',
      validationAction: 'error'
    });
  }
  return E.createCollection('learning_resources', { validator: learningResourcesValidator });
});

// =====================================================
// 4. SHARD KEY + ZONE KEY RANGE CHO learning_resources
// =====================================================
step('shard learning_resources', () =>
  sh.shardCollection('eduhub.learning_resources', { departmentId: 1, courseId: 1 })
);

const MIN = MinKey();
const NEXT = { K1: 'K2', K2: 'K3' };
for (const k of ['K1', 'K2']) {
  step('zone learning_resources ' + k, () =>
    sh.updateZoneKeyRange(
      'eduhub.learning_resources',
      { departmentId: k, courseId: MIN },
      { departmentId: NEXT[k], courseId: MIN },
      k
    )
  );
}

// =====================================================
// 5. CHO BALANCER DUA CHUNK VE DUNG ZONE
// =====================================================
function zonesPlaced(ns) {
  const c = cfgdb.collections.findOne({ _id: ns });
  if (!c) return false;
  const ch = cfgdb.chunks.find({ uuid: c.uuid }).toArray();
  const a = ch.some(x => x.min.departmentId === 'K1' && x.shard === 'rsA');
  const b = ch.some(x => x.min.departmentId === 'K2' && x.shard === 'rsB');
  const bad = ch.some(x =>
    (x.min.departmentId === 'K1' && x.shard !== 'rsA') ||
    (x.min.departmentId === 'K2' && x.shard !== 'rsB')
  );
  return a && b && !bad;
}

for (let i = 0; i < 40; i++) {
  if (zonesPlaced('eduhub.learning_resources')) {
    print('[OK]   Tat ca chunk learning_resources da nam dung zone (K1->rsA, K2->rsB)');
    break;
  }
  if (i === 39) {
    print('[WARN] Chua xong chuyen chunk -> chay sh.status() sau it phut');
  }
  sleep(3000);
}
print('Balancer state: ' + sh.getBalancerState());

if (criticalErrors.length > 0) {
  print('[FAILED] Co ' + criticalErrors.length + ' loi nghiem trong:');
  criticalErrors.forEach(e => print('  - ' + e));
  quit(1);
}
print('[DONE] 01_cluster.js hoan tat khong loi.');
