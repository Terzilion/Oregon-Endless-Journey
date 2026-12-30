uniform float mirrorPass;
// Custom surfaces output display RGB to the canvas. Three's standard
// materials write linear RGB into the offscreen reflection target.
vec3 passColor(vec3 c){
  return mirrorPass>.5 ? sRGBTransferEOTF(vec4(c,1.)).rgb : c;
}
uniform vec3 mist,sky,head,lamps,ahead,sunlight;
uniform float daylight,haze,wet,rain,cloud,clock,lightOn,reflectQ,pond,wash,farLimit,horizon,phaseZ,detail;
uniform sampler2D noiseMap;
float n(vec2 p){return texture2D(noiseMap,p/512.).r;}
float fbm(vec2 p){return n(p)*.55+n(p*2.)*.25+n(p*4.)*.13+n(p*8.)*.07;}

// Integrate density along the eye ray. Keep the low cloud banks fixed to
// route coordinates even when the local origin jumps to the next chunk.
float airDepth(vec3 v){
  float d=length(v);
  vec2 q=vec2(head.x,phaseZ-head.z)+v.xz*vec2(.46,-.46);
  float patches=n(q*vec2(.021,1./18.)+clock*.009);
  float valley=clamp(.97-.0038*v.y,.43,1.22);
  float tau=haze*d*mix(.68,1.24,patches)*valley;
  return 1.-exp(-tau*(.64+.115*tau));
}
float fogg(vec3 v){
  return max(airDepth(v),smoothstep(.72*farLimit,farLimit,length(v)));
}
float lamp(vec3 p){
  vec3 v=p-lamps;
  float d=dot(v,ahead);
  float x=abs(v.x*ahead.z-v.z*ahead.x);
  float width=1.6+max(0.,d)*.37;
  float beam=1.-smoothstep(.2,1.36,abs(x-.71)/width);
  // Low beam follows road grade. A shallow upsweep illuminates the verge.
  float along=max(0.,d);
  float cutoff=1.-smoothstep(-.38,.13+along*.012,v.y-ahead.y*d+.009*along);
  beam*=.62+.38/(1.+.003*along*along);
  return lightOn*beam*cutoff*smoothstep(.25,3.,d)*(1.-smoothstep(6.,72.,d));
}
vec3 fogColor(vec3 v){
  return mix(mist,sky,.35*smoothstep(.06,.46,normalize(v).y));
}
// Soft shoulder for linear light, with a neutral mid-grey response.
vec3 film(vec3 light){
  vec3 c=max(light,vec3(0.));
  return pow(c*(1.+c*.13)/(1.+c*.82),vec3(.45455));
}
