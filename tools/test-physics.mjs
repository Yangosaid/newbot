// Rapier (Apache-2.0) check: a cube dropped from 2 m onto the floor must come to rest on it.
import RAPIER from "@dimforge/rapier3d-compat";
await RAPIER.init();
const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
w.createCollider(RAPIER.ColliderDesc.cuboid(5, .1, 5));
const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 2, 0).setAngvel({ x: 3, y: 1, z: 2 }));
w.createCollider(RAPIER.ColliderDesc.cuboid(.028, .028, .028).setRestitution(.3), b); // a 5.6 cm cube
for (let i = 0; i < 600; i++) w.step();
const y = b.translation().y; console.log("rapier", RAPIER.version(), "rest height", y.toFixed(4), "sleeping", b.isSleeping());
process.exit(Math.abs(y - .128) < .02 ? 0 : 1);
