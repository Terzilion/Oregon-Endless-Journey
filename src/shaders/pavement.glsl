uniform mat4 matrixRef;
uniform vec4 refPlane;
uniform sampler2D reflection;
#if KIND != 3
  uniform sampler2D asphaltBase,asphaltN,asphaltP,gravelBase,gravelN,gravelP;
#endif
float stripe(float p,float w){
  float a=max(.002,.56*fwidth(p));
  return 1.-smoothstep(w-a,w+a,abs(p));
}
#if KIND != 3
// Fixed, short parallax march with an interpolated crossing. Fade before
// grazing angles or minification push the displacement below a pixel.
vec2 parallax(vec2 st,vec3 eye,float d){
  if(d>11.||detail<1.5)return st;
  vec2 du=eye.xz/max(.16,abs(eye.y))*.00039*(1.-smoothstep(5.,11.,d));
  float h=1.-textureLod(asphaltP,st,0.).b;
  float layer=0.;
  for(int i=0;i<6;i++){
    float prev=h-layer;
    if(prev<=0.)break;
    st+=du;
    layer+=1./6.;
    h=1.-textureLod(asphaltP,st,0.).b;
    if(layer>h)st-=du*(layer-h)/max(.001,prev+layer-h);
  }
  return st;
}
#endif
vec3 reflectedLight(vec3 deviation,float d,float lake,float rough){
  // Project perturbed rays in the mirror frame. A screen-space UV offset
  // would rotate the bumps and rain ripples with the camera.
  vec4 pr=matrixRef*vec4(wp+d*deviation,1.);
  vec2 st=pr.xy/max(.01,pr.w)*.5+.5;
  vec3 ref=sRGBTransferEOTF(vec4(mix(mist,sky,.18),1.)).rgb;
  if(reflectQ>.1 && pr.w>0.){
    vec2 edge=min(st,1.-st);
    float valid=smoothstep(.0,.049,min(edge.x,edge.y))*
      (1.-smoothstep(24.+lake*52.,82.+lake*117.,d));
    float error=abs(dot(vec4(wp,1.),refPlane));
    valid*=mix(1.-smoothstep(.10,.74,error),1.,lake);
    vec3 sampleRef=texture2D(reflection,st).rgb;
    if(reflectQ>1.5 && lake<.5){
      vec2 spread=rough*vec2(.003,.019);
      sampleRef=(sampleRef*2.+texture2D(reflection,st+spread).rgb+texture2D(reflection,st-spread).rgb)*.25;
    }
    ref=mix(ref,sampleRef,valid);
  }
  return ref;
}
// Raindrop impact rings are fixed to the pavement and advance only in time.
vec2 rings(vec2 q,float d){
  if(rain<.03||d>23.||detail<1.5)return vec2(0.);
  vec2 cells=q*5.;
  vec3 seed=texture2D(noiseMap,(floor(cells)+.5)/512.).rgb;
  vec2 delta=fract(cells)-.3-seed.xy*.4;
  float cycle=fract(clock*1.82+seed.z*3.);
  float r=length(delta);
  float front=r-cycle*.32;
  float wave=sin(front*73.)*exp(-abs(front)*24.)*(1.-cycle);
  return delta/max(.015,r)*wave*rain*(1.-smoothstep(8.,23.,d));
}
void main(){
  float x=abs(uv0.x);
  vec3 v=wp-cameraPosition;
  float d=length(v);
  vec3 eye=normalize(v);
  float air=fogg(v);
  if(air>.997){gl_FragColor=vec4(fogColor(v),1.);return;}
  vec2 q=vec2(wp.x,uv0.y);
  float beam=lamp(wp)*(1.-.91*daylight*daylight);
  float shadow=d<58. ? (1.-getShadowMask())*(1.-smoothstep(29.,56.,d)):0.;
  vec3 rgb;
  float alpha=1.;
  #if KIND == 3
    float chop=fbm(q*vec2(.78,5.)+clock*vec2(.33,-.38));
    vec2 wind=texture2D(noiseMap,(q*vec2(4.,17.)-clock*.65)/512.).rg-.5;
    vec2 ripples=wind*vec2(.016,.061)+(chop-.5)*vec2(.01,.075);
    ripples+=rings(q,d)*.036;
    vec3 surfaceN=normalize(vec3(ripples.x,1.,ripples.y));
    vec3 reflectionColor=reflectedLight(reflect(eye,surfaceN)-reflect(eye,vec3(0.,1.,0.)),d,1.,0.);
    reflectionColor=sRGBTransferOETF(vec4(reflectionColor,1.)).rgb;
    float cosine=abs(dot(eye,surfaceN));
    float fresnel=.021+.979*pow(1.-cosine,5.);
    // uv0.x is the depth interpolated from the same clipped bed triangle.
    float absorption=1.-exp(-1.65*x/max(.22,cosine));
    alpha=mix(absorption,1.,fresnel)*smoothstep(0.,.045,x);
    vec3 scatter=mix(vec3(.24,.278,.215),vec3(.078,.158,.154),absorption)*daylight;
    rgb=mix(scatter,reflectionColor,min(1.,fresnel/max(.001,alpha)));
    rgb+=daylight*(chop-.5)*.054;
  #else
    // Two independently offset samples break up long repeating asphalt cracks.
    // Tile lengths divide the 9216 m route coordinate period exactly.
    vec3 geo=normalize(face);
    vec3 T=normalize(vec3(geo.y,-geo.x,0.));
    vec3 B=cross(geo,T);
    vec2 st=parallax(uv0/3.,vec3(dot(eye,T),dot(eye,geo),dot(eye,B)),d);
    vec2 alt=st*1.25+vec2(.53,.19);
    float blend=smoothstep(.32,.68,fbm(q*vec2(.26,2./9.)));
    vec3 packedA=mix(texture2D(asphaltP,st).rgb,texture2D(asphaltP,alt).rgb,blend);
    vec3 asphalt=mix(texture2D(asphaltBase,st).rgb,texture2D(asphaltBase,alt).rgb,blend);
    vec2 bumps=mix(texture2D(asphaltN,st).rg,texture2D(asphaltN,alt).rg,blend)-.5;
    if(detail>.35 && d<21.) bumps+=(texture2D(asphaltN,st*3.).rg-.5)*.29*(1.-smoothstep(8.,21.,d));
    float aggregate=packedA.b;
    float grit=n(uv0*82.);
    float stain=fbm(q*vec2(1.07,5./9.));
    float washes=fbm(uv0*vec2(3.2,1./9.));
    float tire=1.-smoothstep(.15,.53,abs(abs(x-1.94)-.84)+.21*(washes-.5));
    float edgeRubble=0.,yellow=0.,white=0.,flood=0.;
    #if KIND == 1
      yellow=stripe(x-.124,.054);
      white=stripe(x-3.86,.084);
      edgeRubble=smoothstep(4.12,4.52,x+.36*(stain-.46)+.11*(grit-.5));
      flood=pond*(1.-smoothstep(13.,31.,abs(wp.z-wash)+stain*5.));
    #endif
    if(edgeRubble>0.){
      asphalt=mix(asphalt,texture2D(gravelBase,q/3.).rgb*.57,edgeRubble);
      packedA=mix(packedA,texture2D(gravelP,q/3.).rgb,edgeRubble);
      bumps=mix(bumps,texture2D(gravelN,q/3.).rg-.5,edgeRubble);
    }
    // Long depressions collect water in wheel paths. Crossfall,
    // longitudinal grade and porous gravel drain faster than level asphalt.
    float depression=.55*stain+.29*washes+.16*(1.-aggregate)+.082*tire;
    float drainage=smoothstep(.025,.105,length(geo.xz));
    float puddle=smoothstep(.55,.70,depression-.59*(1.-wet)-.105*drainage);
    float water=max(puddle*(1.-edgeRubble),flood);
    float filmDepth=wet*clamp(.65+.38*stain-.18*tire-.33*edgeRubble,0.,1.);
    float rough=mix(clamp(packedA.g*.74+.29-.26*filmDepth,.32,1.),.065,water);
    float paint=white+yellow;
    float wear=smoothstep(.20,.59,aggregate+.48*(grit-.5)+.27*(stain-.5)-.08*tire);
    vec3 base=asphalt*vec3(.67,.73,.79)*(.61+stain*.44+.26*washes-.12*tire)*packedA.r;
    base*=1.-.57*filmDepth;
    base=mix(base,white*vec3(.66,.68,.67)+yellow*vec3(.96,.44,.038),wear*paint);
    vec3 N=normalize(geo+(T*bumps.x+B*bumps.y)*(1.-.94*water));
    float spec=pow(max(0.,dot(N,normalize(sunlight-eye))),mix(110.,9.,rough));
    vec3 lit=base*(.74+.44*max(0.,dot(N,sunlight)))*(1.-shadow*(.58-.36*cloud));
    lit+=spec*(.036+.22*filmDepth)*(1.-cloud*.88)*(1.-shadow);
    lit*=daylight*daylight;
    lit+=(base+.012)*vec3(.84,.72,.47)*beam;
    #if NUM_POINT_LIGHTS > 0
      vec3 viewPos=(viewMatrix*vec4(wp,1.)).xyz;
      for(int i=0;i<NUM_POINT_LIGHTS;i++){
        IncidentLight L;
        getPointLightInfo(pointLights[i],viewPos,L);
        vec3 dir=inverseTransformDirection(L.direction,viewMatrix);
        float glint=pow(max(.0,dot(N,normalize(dir-eye))),mix(68.,8.,rough));
        lit+=L.color*(base*max(0.,dot(N,dir))*.36+vec3(.085*filmDepth*glint));
      }
    #endif
    vec2 drops=texture2D(noiseMap,(q*vec2(6.,22.)+clock*vec2(.6,3.8))/512.).gb-.5;
    vec2 warp=bumps*vec2(.085,.20)*rough+(.45-stain)*vec2(.005,.015);
    warp+=(drops*rain*vec2(.005,.016)+.023*rings(q,d))*water;
    vec3 filmNormal=normalize(geo+T*warp.x+B*warp.y);
    vec3 ref=reflectedLight(reflect(eye,filmNormal)-reflect(eye,geo),d,0.,rough);
    float grazing=1.-clamp(abs(dot(eye,geo)),0.,1.);
    float fresnel=.0204+.9796*pow(grazing,5.);
    float sheen=filmDepth*filmDepth*(1.-.82*rough)*(.25+.75*aggregate);
    float weight=fresnel*mix(min(1.,sheen*1.14),.93,water)*(1.-.68*paint*wear*(1.-flood));
    if(reflectQ<.5) weight*=.22;
    vec3 toLamp=lamps-wp;
    float glint=pow(max(0.,dot(N,normalize(toLamp-eye*d))),mix(48.,6.,rough));
    lit+=vec3(1.,.82,.57)*beam*(.35+aggregate)*(.012+.02*filmDepth+.09*glint*water);
    rgb=film(mix(lit,ref,clamp(weight,0.,1.)));
  #endif
  gl_FragColor=vec4(mix(rgb,fogColor(v),air),alpha);
}
