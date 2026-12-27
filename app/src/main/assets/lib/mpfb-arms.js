/* 💪 realistic arms made with MPFB2 (assets CC0): a normal bone hierarchy (upperarm > lowerarm > hand > 3 bones per finger).
   A finger curl is a turn of each finger bone about the "across the knuckles" axis, expressed once in the bone's own frame;
   + bends toward the palm. Same angle convention as handPose() in hands.js, so the game's gestures drive both rigs. */
function mpfbRig(root,side){root.updateMatrixWorld(true);var B={},s="_"+side;root.traverse(function(o){if(o.isBone)B[o.name]=o});
  var wp=function(n){return B[n+s].getWorldPosition(new THREE.Vector3())},wq=function(b){return b.getWorldQuaternion(new THREE.Quaternion())};
  var across=wp("pinky_01").sub(wp("index_01")).normalize(),fdir=wp("middle_02").sub(wp("middle_01")).normalize();
  /* a mirrored hand flips the cross product, so the left side is negated: palm is always the palm side */
  var palm=new THREE.Vector3().crossVectors(fdir,across).normalize().multiplyScalar(side==="r"?1:-1);
  /* the palm is on the side the fingers bend to: check with a test bend of the middle finger */
  var rig={B:B,side:side,s:s,rest:{},ax:{},sp:{},hand:B["hand"+s],upper:B["upperarm"+s],lower:B["lowerarm"+s]};
  Object.keys(B).forEach(function(n){rig.rest[n]=B[n].quaternion.clone()});
  var hq=wq(rig.hand).invert();rig.acrossH=across.clone().applyQuaternion(hq);rig.palmH=palm.clone().applyQuaternion(hq);
  ["thumb","index","middle","ring","pinky"].forEach(function(f){rig.ax[f]=[];for(var k=1;k<=3;k++){var b=B[f+"_0"+k+s],lq=wq(b).invert();
      var axW=f==="thumb"?new THREE.Vector3().crossVectors(wp(f+"_0"+Math.min(3,k+1)).sub(wp(f+"_0"+k)).normalize(),palm).normalize():across.clone();
      if(f==="thumb"&&k===3)axW=new THREE.Vector3().crossVectors(wp("thumb_03").sub(wp("thumb_02")).normalize(),palm).normalize();
      var a=axW.applyQuaternion(lq).normalize();
      /* sign: a small + turn must move the next joint toward the palm */
      var tip=(k<3?B[f+"_0"+(k+1)+s]:null);if(tip){var p0=wp(f+"_0"+(k+1)),q0=b.quaternion.clone();b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(a,.3));root.updateMatrixWorld(true);var d=wp(f+"_0"+(k+1)).sub(p0);b.quaternion.copy(q0);root.updateMatrixWorld(true);if(d.dot(palm)<0)a.negate()}
      else{var pa=rig.ax[f][k-2];if(pa){/* last bone: same sense as the previous one, in its own frame */var w=pa.clone().applyQuaternion(wq(B[f+"_0"+(k-1)+s]));a=w.applyQuaternion(lq).normalize()}}
      rig.ax[f].push(a)}
    var b1=B[f+"_01"+s];rig.sp[f]=palm.clone().applyQuaternion(wq(b1).invert()).normalize()});
  return rig}
/* A: {index:[c1,c2,c3], middle, ring, pinky, thumb:[c1,c2,c3], spread, thumbOpp} — radians, + toward the palm */
var _mq=new THREE.Quaternion();
function mpfbPose(rig,A){var B=rig.B,s=rig.s;["thumb","index","middle","ring","pinky"].forEach(function(f){var ang=A[f]||[0,0,0];
  for(var k=1;k<=3;k++){var n=f+"_0"+k+s,b=B[n];b.quaternion.copy(rig.rest[n]).multiply(_mq.setFromAxisAngle(rig.ax[f][k-1],ang[k-1]||0));
    if(k===1&&f!=="thumb"&&A.spread)b.quaternion.multiply(_mq.setFromAxisAngle(rig.sp[f],{index:-1,middle:-.3,ring:.4,pinky:1}[f]*A.spread*(rig.side==="r"?1:-1)));
    if(k===1&&f==="thumb"&&A.thumbOpp)b.quaternion.multiply(_mq.setFromAxisAngle(rig.sp.thumb,A.thumbOpp*(rig.side==="r"?1:-1)))}})}
/* two-bone IK: put the wrist at W (world), elbow toward the pole P (world), then turn the hand to world quaternion HQ */
var _v1=new THREE.Vector3(),_v2=new THREE.Vector3(),_v3=new THREE.Vector3(),_m4=new THREE.Matrix4(),_q1=new THREE.Quaternion(),_q2=new THREE.Quaternion();
function setBoneWorldQuat(b,q){b.parent.getWorldQuaternion(_q2);b.quaternion.copy(_q2.invert().multiply(q));b.updateMatrixWorld(true)}
function boneAim(b,dir,hinge){/* world rotation with local +Y along dir and local +X along hinge */var y=dir.clone().normalize(),x=hinge.clone().addScaledVector(y,-hinge.dot(y)).normalize(),z=new THREE.Vector3().crossVectors(x,y);
  _m4.makeBasis(x,y,z);return new THREE.Quaternion().setFromRotationMatrix(_m4)}
function armIK(rig,W,P,HQ){var U=rig.upper,L=rig.lower,H=rig.hand;U.parent.updateMatrixWorld(true);
  if(!rig.len){var a=U.getWorldPosition(new THREE.Vector3()),b=L.getWorldPosition(new THREE.Vector3()),c=H.getWorldPosition(new THREE.Vector3());var sc0=U.parent.getWorldScale(new THREE.Vector3()).x;rig.len=[a.distanceTo(b)/sc0,b.distanceTo(c)/sc0];
    /* the rest twist of each bone around its own axis, measured against the elbow hinge so it is kept */
    var hingeW=new THREE.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(b)).normalize();if(hingeW.lengthSq()<1e-6)hingeW.set(1,0,0);
    rig.uOff=boneAim(U,b.clone().sub(a),hingeW).invert().multiply(U.getWorldQuaternion(new THREE.Quaternion()));
    rig.lOff=boneAim(L,c.clone().sub(b),hingeW).invert().multiply(L.getWorldQuaternion(new THREE.Quaternion()))}
  var S=U.getWorldPosition(new THREE.Vector3()),sc=U.parent.getWorldScale(new THREE.Vector3()).x,l1=rig.len[0]*sc,l2=rig.len[1]*sc;
  var d=_v1.subVectors(W,S),D=Math.min(d.length(),(l1+l2)*.999),dir=d.clone().normalize();
  var cosA=(l1*l1+D*D-l2*l2)/(2*l1*D),A=Math.acos(Math.max(-1,Math.min(1,cosA)));
  var pole=_v2.subVectors(P,S);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
  var E=S.clone().addScaledVector(dir,Math.cos(A)*l1).addScaledVector(pole,Math.sin(A)*l1),Wc=S.clone().addScaledVector(dir,D);
  var hinge=new THREE.Vector3().crossVectors(E.clone().sub(S),Wc.clone().sub(E)).normalize();if(hinge.lengthSq()<1e-6)hinge.crossVectors(dir,pole).normalize();
  setBoneWorldQuat(U,boneAim(U,E.clone().sub(S),hinge).multiply(rig.uOff));
  setBoneWorldQuat(L,boneAim(L,Wc.clone().sub(E),hinge).multiply(rig.lOff));
  if(HQ)setBoneWorldQuat(H,HQ)}
/* ✋ finger IK: each fingertip is driven to a contact point (world) by damped least squares on its joint angles.
   Fingers: [knuckle, middle (+tip follows at 0.7), spread]; thumb: [base curl, opposition, middle (+tip at 0.8)].
   Warm-started from the last frame, a few iterations are enough; angles stay inside human limits. */
var _tv=new THREE.Vector3(),_tw=new THREE.Vector3(),_te=new THREE.Vector3();
var FLIM={f:[[-.35,1.65],[-.05,1.85],[-.35,.35]],t:[[-.8,1.3],[-1.3,1.3],[-.3,1.4]]};
function fingerApply(rig,f,p){var B=rig.B,s=rig.s,ax=rig.ax[f],b1=B[f+"_01"+s],b2=B[f+"_02"+s],b3=B[f+"_03"+s];
  if(f==="thumb"){b1.quaternion.copy(rig.rest[b1.name]).multiply(_mq.setFromAxisAngle(ax[0],p[0])).multiply(_mq.setFromAxisAngle(rig.sp.thumb,p[1]*(rig.side==="r"?1:-1)));
    b2.quaternion.copy(rig.rest[b2.name]).multiply(_mq.setFromAxisAngle(ax[1],p[2]));b3.quaternion.copy(rig.rest[b3.name]).multiply(_mq.setFromAxisAngle(ax[2],p[2]*.8))}
  else{b1.quaternion.copy(rig.rest[b1.name]).multiply(_mq.setFromAxisAngle(ax[0],p[0])).multiply(_mq.setFromAxisAngle(rig.sp[f],p[2]*(rig.side==="r"?1:-1)));
    b2.quaternion.copy(rig.rest[b2.name]).multiply(_mq.setFromAxisAngle(ax[1],p[1]));b3.quaternion.copy(rig.rest[b3.name]).multiply(_mq.setFromAxisAngle(ax[2],p[1]*.7))}
  b1.updateMatrixWorld(true)}
function fingerTip(rig,f,out){var b=rig.B[f+"_03"+rig.s];if(!rig.tipL){rig.tipL={};["thumb","index","middle","ring","pinky"].forEach(function(g){rig.tipL[g]=rig.B[g+"_03"+rig.s].position.length()*(g==="thumb"?1:.92)})}
  return out.set(0,rig.tipL[f],0).applyMatrix4(b.matrixWorld)}
/* one damped-least-squares step moving point "pt" (0: tip, 2: middle joint, 3: last joint) toward T */
var _J=[[0,0,0],[0,0,0],[0,0,0]];
function jointPos(rig,f,pt,out){if(pt===0)return fingerTip(rig,f,out);return rig.B[f+"_0"+pt+rig.s].getWorldPosition(out)}
function dlsStep(rig,f,p,pt,T,lim,lam,maxStep){fingerApply(rig,f,p);jointPos(rig,f,pt,_tv);_te.subVectors(T,_tv);var e2=_te.lengthSq();if(e2<1e-7)return 0;var d=.02,J=_J;
  for(var j=0;j<3;j++){p[j]+=d;fingerApply(rig,f,p);jointPos(rig,f,pt,_tw);p[j]-=d;J[0][j]=(_tw.x-_tv.x)/d;J[1][j]=(_tw.y-_tv.y)/d;J[2][j]=(_tw.z-_tv.z)/d}
  var A=[[0,0,0],[0,0,0],[0,0,0]],e=[_te.x,_te.y,_te.z];for(var r=0;r<3;r++)for(var c=0;c<3;c++){A[r][c]=J[r][0]*J[c][0]+J[r][1]*J[c][1]+J[r][2]*J[c][2]+(r===c?lam+1e-9:0)}
  var det=A[0][0]*(A[1][1]*A[2][2]-A[1][2]*A[2][1])-A[0][1]*(A[1][0]*A[2][2]-A[1][2]*A[2][0])+A[0][2]*(A[1][0]*A[2][1]-A[1][1]*A[2][0]);if(Math.abs(det)<1e-12)return Math.sqrt(e2);
  var I=[[(A[1][1]*A[2][2]-A[1][2]*A[2][1])/det,(A[0][2]*A[2][1]-A[0][1]*A[2][2])/det,(A[0][1]*A[1][2]-A[0][2]*A[1][1])/det],[(A[1][2]*A[2][0]-A[1][0]*A[2][2])/det,(A[0][0]*A[2][2]-A[0][2]*A[2][0])/det,(A[0][2]*A[1][0]-A[0][0]*A[1][2])/det],[(A[1][0]*A[2][1]-A[1][1]*A[2][0])/det,(A[0][1]*A[2][0]-A[0][0]*A[2][1])/det,(A[0][0]*A[1][1]-A[0][1]*A[1][0])/det]];
  var y=[I[0][0]*e[0]+I[0][1]*e[1]+I[0][2]*e[2],I[1][0]*e[0]+I[1][1]*e[1]+I[1][2]*e[2],I[2][0]*e[0]+I[2][1]*e[1]+I[2][2]*e[2]];
  for(j=0;j<3;j++){var dp=J[0][j]*y[0]+J[1][j]*y[1]+J[2][j]*y[2];p[j]=Math.max(lim[j][0],Math.min(lim[j][1],p[j]+Math.max(-maxStep,Math.min(maxStep,dp))))}return Math.sqrt(e2)}
/* box: {inv: world->cube matrix, M: cube->world, h: half size + finger thickness}. Joints that end up inside the cube are pushed out to the nearest face */
var _bl=new THREE.Vector3();
/* box: a cube {M, inv, h} (half size h), or a box with its own bounds {M, inv, lo, hi: Vector3, ex: [x−,x+,y−,y+,z−,z+]} whose faces marked false in ex are
   inside the cube (between a turning layer and the part that stays: never a way out), or a list of them (the cube as it is drawn mid-turn) */
var _bo=new THREE.Vector3(),_bc=new THREE.Vector3();
function pushOut(rig,f,p,box,lim){if(box&&box.length!==undefined){var any=false;for(var i=0;i<box.length;i++)if(pushOut(rig,f,p,box[i],lim))any=true;return any}
  fingerApply(rig,f,p);var best=null,G=!!box.lo;for(var k=0;k<3;k++){var pt=[2,3,0][k];jointPos(rig,f,pt,_bl);_bl.applyMatrix4(box.inv);var sc=pt===0?.98:1;
    if(!G){var h=box.h*sc,ax=Math.abs(_bl.x),ay=Math.abs(_bl.y),az=Math.abs(_bl.z);if(ax<h&&ay<h&&az<h){var dx=h-ax,dy=h-ay,dz=h-az,dm=Math.min(dx,dy,dz);if(!best||dm>best.dm){var q=_bl.clone();
      if(dx===dm)q.x=Math.sign(q.x||1)*h*1.02;else if(dy===dm)q.y=Math.sign(q.y||1)*h*1.02;else q.z=Math.sign(q.z||1)*h*1.02;best={dm:dm,pt:pt,q:q}}}continue}
    var L=box.lo,H=box.hi,ins=true,ks=["x","y","z"],dm2=1e9,kk=null,sd=0;_bc.addVectors(L,H).multiplyScalar(.5);
    for(var a=0;a<3;a++){var c=ks[a],l=_bc[c]+(L[c]-_bc[c])*sc,u=_bc[c]+(H[c]-_bc[c])*sc;if(!(_bl[c]>l&&_bl[c]<u)){ins=false;break}
      if(box.ex[2*a]&&_bl[c]-l<dm2){dm2=_bl[c]-l;kk=c;sd=-1}if(box.ex[2*a+1]&&u-_bl[c]<dm2){dm2=u-_bl[c];kk=c;sd=1}}
    if(ins&&kk&&(!best||dm2>best.dm)){var q2=_bl.clone(),o=.02*(H[kk]-L[kk])/2+.02*box.h0;q2[kk]=sd>0?H[kk]+o:L[kk]-o;best={dm:dm2,pt:pt,q:q2}}}
  if(best)dlsStep(rig,f,p,best.pt,best.q.applyMatrix4(box.M),lim,.008,.3);return !!best}
function fingerIK(rig,f,T,p,iters,box){var lim=f==="thumb"?FLIM.t:FLIM.f,err=0;
  for(var it=0;it<(iters||5);it++){err=dlsStep(rig,f,p,0,T,lim,.012,.35);if(box)pushOut(rig,f,p,box,lim);if(err<.01)break}
  if(box)for(it=0;it<2;it++)if(!pushOut(rig,f,p,box,lim))break;
  fingerApply(rig,f,p);return fingerTip(rig,f,_tv).distanceTo(T)}
