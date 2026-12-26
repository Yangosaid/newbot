/* ✋ rigged WebXR hands have every joint parented to the wrist, so a finger curl is done by forward kinematics: each joint's
   position and turn are rebuilt from the rest pose, joint after joint, in the hand's own space */
var HANDP=["metacarpal","phalanx-proximal","phalanx-intermediate","phalanx-distal","tip"];
function handRig(root){root.updateMatrixWorld(true);var B={},inv=new THREE.Matrix4().copy(root.matrixWorld).invert();root.traverse(function(o){if(o.isBone)B[o.name]=o});
  var rig={root:root,ch:{}};["thumb","index","middle","ring","pinky"].forEach(function(f){var names=HANDP.map(function(p){return f==="thumb"?(p==="phalanx-intermediate"?null:"thumb-"+p):f+"-finger-"+p}).filter(Boolean);
    rig.ch[f]=names.map(function(n){var b=B[n],m=new THREE.Matrix4().multiplyMatrices(inv,b.matrixWorld),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();m.decompose(p,q,s);return {b:b,p:p,q:q}})});
  /* the curl axis: across the hand (index knuckle to pinky knuckle), the thumb's own axis is set per pose */
  rig.across=new THREE.Vector3().subVectors(rig.ch.pinky[1].p,rig.ch.index[1].p).normalize();
  rig.palm=new THREE.Vector3().subVectors(rig.ch.thumb[3].p,rig.ch.index[0].p).projectOnPlane(new THREE.Vector3().subVectors(rig.ch.middle[4].p,rig.ch.middle[0].p).normalize()).normalize();
  return rig}
/* angles: per finger, [knuckle, middle, tip] curl in radians (+ = towards the palm); thumb uses its own axis */
function handPose(rig,A){var pw=new THREE.Matrix4(),rootM=rig.root.matrixWorld;
  Object.keys(rig.ch).forEach(function(f){var c=rig.ch[f],ang=A[f]||[0,0,0],ax=f==="thumb"?(A.thumbAxis||rig.across):rig.across,sg=A.sign||1;
    /* rebuild cleanly: cumulative turns per joint */
    var cum=new THREE.Quaternion(),pos=c[0].p.clone();if(A.spread&&f!=="thumb")cum.setFromAxisAngle(rig.palm,{index:-1,middle:-.3,ring:.4,pinky:1}[f]*A.spread*sg);
    for(k=0;k<c.length;k++){if(k>0)pos=pos.clone().add(new THREE.Vector3().subVectors(c[k].p,c[k-1].p).applyQuaternion(cum));
      if(k<3){cum=cum.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ax,-(ang[k]||0)*sg))}
      var wq=cum.clone().multiply(c[k].q),b=c[k].b;
      /* into the bone's parent space (the parent never moves relative to the root) */
      var m=new THREE.Matrix4().compose(pos,wq,new THREE.Vector3(1,1,1)).premultiply(rootM);b.parent.updateMatrixWorld(true);pw.copy(b.parent.matrixWorld).invert();m.premultiply(pw);
      m.decompose(b.position,b.quaternion,new THREE.Vector3())}})}
