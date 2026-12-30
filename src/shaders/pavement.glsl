uniform mat4 matrixRef;
#if KIND == 2
  uniform vec4 sitePose;
  uniform float siteKind;
  uniform vec2 secondIsland;
#endif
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
vec3 reflectedLight(vec2 distortion,float d,float lake){
  vec4 pr=matrixRef*vec4(wp,1.);
  vec2 st=pr.xy/max(.01,pr.w)*.5+.5+distortion;
  vec3 ref=mix(mist,sky,.18);
  if(reflectQ>.1 && pr.w>0.){
    vec2 edge=min(st,1.-st);
    float valid=smoothstep(.0,.049,min(edge.x,edge.y))*
      (1.-smoothstep(24.+lake*52.,82.+lake*117.,d));
    ref=mix(ref,texture2D(reflection,st).rgb,valid);
  }
  return ref;
}
void main(){
  float x=abs(uv0.x);
  #if KIND == 2
    if(x<3.64)discard;
  #endif
  vec3 v=wp-cameraPosition;
  float d=length(v);
  vec3 eye=normalize(v);
  float air=fogg(v);
  if(air>.997){gl_FragColor=vec4(fogColor(v),1.);return;}
  vec2 q=vec2(wp.x,uv0.y);
  float beam=lamp(wp);
  float shadow=d<58. ? (1.-getShadowMask())*(1.-smoothstep(29.,56.,d)):0.;
  vec3 rgb;
  #if KIND == 3
    float chop=fbm(q*vec2(.78,5.)+clock*vec2(.33,-.38));
    vec2 wind=texture2D(noiseMap,(q*vec2(4.,17.)-clock*.65)/512.).rg-.5;
    vec3 reflectionColor=reflectedLight(wind*vec2(.016,.061)+(chop-.5)*vec2(.01,.075),d,1.);
    float fresnel=pow(1.-abs(eye.y),4.);
    rgb=mix(vec3(.088,.151,.142)*daylight,reflectionColor,.24+.63*fresnel);
    rgb+=daylight*(chop-.5)*.084;
  #else
    // Two independently offset samples break up long repeating asphalt cracks.
    // Tile lengths divide the 9216 m route coordinate period exactly.
    vec2 st=parallax(uv0/3.,eye,d);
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
    #if KIND == 2
      // Project markings onto both the curved slip lane and the apron.
      // Both surfaces share a frame with the service building and pumps.
      vec2 rel=wp.xz-sitePose.xy;
      vec2 lot=vec2(dot(rel,sitePose.zw),dot(rel,vec2(-sitePose.w,sitePose.z)))+vec2(9.6,0.);
      if(siteKind>.5 && abs(lot.y)<24. && lot.x>5.5 && lot.x<36.){
        bool gas=siteKind<1.5;
        float z=abs(lot.y), lane=abs(lot.x-9.6);
        float grime=.15*stain+.18*grit;
        float track=1.-smoothstep(.09,.49,abs(lane-.81)+grime*.36);
        if(gas){
          vec2 island=lot.x<(12.+secondIsland.x)*.5?vec2(12.,0.):secondIsland;
          vec2 bay=abs(lot-island+vec2(0.,.55));
          z=bay.y;
          float pad=(1.-smoothstep(4.44,4.52,bay.x))*(1.-smoothstep(10.43,10.52,z));
          // Expansion joints, tire paths and irregular oil stains in the concrete.
          vec2 joint=abs(fract((lot-vec2(12.,0.))/vec2(3.,3.13)+.5)-.5);
          float seam=max(stripe(joint.x,.004),stripe(joint.y,.004));
          float oil=1.-smoothstep(.31,.81,abs(bay.x-2.37)+.46*(washes-.51)+grime);
          float rubber=1.-smoothstep(.11,.42,abs(abs(bay.x-2.37)-.81)+grime*.38);
          vec3 cement=vec3(.39,.385,.354)*(.6+.31*grit+.18*stain)*(.76+.24*aggregate);
          cement*=1.-.33*seam-.36*oil-.14*rubber;
          asphalt=mix(asphalt,cement,pad*.81);
          float rail=stripe(bay.x-1.08,.044)*(1.-smoothstep(9.32,9.38,z));
          float hatch=stripe(fract((lot.x+lot.y)*1.58)-.5,.083)*step(bay.x,1.08)*step(8.7,z)*step(z,9.32);
          yellow=max(rail,hatch);
          white=stripe(bay.x-4.1,.048)*step(z,10.47);
          lane=abs(bay.x-2.37);
        }
        // Tapered arrows at the entrance and departure, worn through in places.
        float arrowZ=lot.y-sign(lot.y)*13.4;
        float headWidth=.62*(arrowZ+1.24);
        float arrow=max(stripe(lane,.125)*step(-.4,arrowZ)*step(arrowZ,1.24),
          stripe(lane,clamp(headWidth,0.,.61))*step(-1.24,arrowZ)*step(arrowZ,-.31));
        white=max(white,arrow*.87);
        asphalt*=1.-track*.16;
        z=abs(lot.y);
        float wall=gas ? 30.75 : 12.84;
        float contact=(1.-smoothstep(.0,1.34,abs(lot.x-wall)))*(1.-smoothstep(gas?11.:4.,gas?12.5:5.,z));
        asphalt*=1.-.56*contact;
      }
    #endif
    if(edgeRubble>0.){
      asphalt=mix(asphalt,texture2D(gravelBase,q/3.).rgb*.57,edgeRubble);
      packedA=mix(packedA,texture2D(gravelP,q/3.).rgb,edgeRubble);
      bumps=mix(bumps,texture2D(gravelN,q/3.).rg-.5,edgeRubble);
    }
    float hollows=.52*stain+.28*washes+.2*(1.-aggregate)-.081*tire;
    float puddle=smoothstep(.47,.625,hollows+wet*.55-.435)*smoothstep(.18,.67,wet);
    float water=max(puddle,flood);
    float filmDepth=clamp(wet*(.79+.41*stain-.14*tire),0.,1.);
    float rough=mix(packedA.g,.055,water)*mix(1.,.53,filmDepth);
    float paint=white+yellow;
    float wear=smoothstep(.12,.46,aggregate+.35*(grit-.5)+.12*(stain-.5));
    vec3 base=asphalt*vec3(.67,.73,.79)*(.61+stain*.44+.26*washes-.12*tire)*packedA.r;
    base*=1.-.56*filmDepth;
    base=mix(base,white*vec3(.66,.68,.67)+yellow*vec3(.96,.44,.038),wear*paint);
    vec3 N=normalize(vec3(bumps.x,1.,-bumps.y)*(1.-.9*water)+vec3(0.,water,0.));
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
    rgb=film(lit);
    vec2 drops=texture2D(noiseMap,(q*vec2(6.,22.)+clock*vec2(.6,3.8))/512.).gb-.5;
    vec2 warp=bumps*vec2(.062,.16)*rough+(.45-stain)*vec2(.007,.03);
    warp+=drops*rain*vec2(.004,.012)*water;
    vec3 ref=reflectedLight(warp,d,0.);
    float fresnel=pow(1.-abs(eye.y),4.);
    float weight=filmDepth*(.085+.54*fresnel+.26*water)*(1.-.37*rough);
    if(reflectQ<.5) weight*=.21;
    weight*=1.-.65*paint*wear;
    rgb=mix(rgb,ref,max(weight,.79*flood));
    rgb+=vec3(.023,.018,.012)*beam*(.71+aggregate);
  #endif
  gl_FragColor=vec4(mix(rgb,fogColor(v),air),1.);
}
