uniform sampler2D mossBase,mossP,mossN;
#if KIND == 0
  uniform sampler2D duffBase,duffN,duffP,floorBase,floorN,floorP,meadowBase,meadowN,meadowP;
#endif

vec3 triplanar(sampler2D tex,vec3 p,vec3 w){
  return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;
}
void main(){
  vec3 v=wp-cameraPosition;
  float d=length(v);
  vec3 N=normalize(face);
  #if KIND == 0
    if(mirrorPass>.5 && (abs(uv0.x)<5.4 || wp.y<head.y-1.45))discard;
    vec3 p=vec3(wp.xy,-uv0.y);
  #else
    vec3 p=vec3(wp.xy,wp.z-phaseZ);
  #endif
  float air=max(airDepth(v),smoothstep(.72*horizon,horizon,d));
  vec3 veil=fogColor(v);
  if(air>.996){gl_FragColor=vec4(veil,1.);return;}
  float patchiness=fbm(p.xz*vec2(.085,1./9.));
  float slope=1.-clamp(N.y,0.,1.);
  float wall=smoothstep(.12,.48,slope+.27*(patchiness-.5));
  vec3 base;
  float rough, cavity;
  if(d>65.+detail*40. || abs(mirrorPass)>.5){
    float evergreen=n(p.xz*vec2(.48,.5));
    base=mix(vec3(.016,.03,.021),vec3(.097,.109,.10),wall)*(.5+patchiness*.68+evergreen*.4);
    cavity=1.;
    rough=.83;
  }else{
    vec3 w=pow(abs(N),vec3(5.));
    w/=max(.0001,dot(w,vec3(1.)));
    #if KIND == 4
      vec3 cliff=p/2.25;
      wall=1.;
    #else
      vec3 cliff=p/4.5;
    #endif
    vec3 rockBase=vec3(0.),rockP=vec3(1.,.8,.5),rockN=N;
    if(wall>.001){
      // Project each tangent-frame perturbation onto the common geometric normal.
      rockBase=triplanar(mossBase,cliff,w);
      rockP=triplanar(mossP,cliff,w);
      vec2 nx=texture2D(mossN,cliff.zy).xy*2.-1.;
      vec2 ny=texture2D(mossN,cliff.xz).xy*2.-1.;
      vec2 nz=texture2D(mossN,cliff.xy).xy*2.-1.;
      rockN=normalize(N+.84*(vec3(0.,nx.yx)*w.x+vec3(ny.x,0.,ny.y)*w.y+vec3(nz,0.)*w.z));
      float lichen=smoothstep(.26,.64,patchiness+.38*N.y-.24*rockP.b);
      rockBase*=mix(vec3(.64,.65,.68),vec3(.49,.69,.36),lichen);
    }
    #if KIND == 0
      vec2 q=p.xz/3.;
      float growth=fbm(p.xz*vec2(.57,.5));
      vec3 litter=texture2D(duffP,q).rgb;
      vec3 moss=texture2D(meadowP,p.xz/9.).rgb;
      float drain=smoothstep(4.5,6.85,abs(uv0.x)+.68*(growth-.5));
      float green=smoothstep(.36,.65,patchiness+.45*(growth-.5)+.57*(moss.b-litter.b)-.10*slope);
      vec3 dirt=texture2D(floorP,p.xz/2.25).rgb;
      float soilMix=smoothstep(.08,.84,drain+.31*(litter.b-dirt.b));
      vec3 soil=mix(texture2D(duffBase,q).rgb*vec3(.63,.78,.62),
         texture2D(meadowBase,p.xz/9.).rgb*vec3(.57,.77,.53),green);
      soil=mix(texture2D(floorBase,p.xz/2.25).rgb*vec3(.88,.9,.91),soil,soilMix);
      vec3 props=mix(dirt,mix(litter,moss,green),soilMix);
      vec2 tangent=mix(texture2D(floorN,p.xz/2.25).rg,
        mix(texture2D(duffN,q).rg,texture2D(meadowN,p.xz/9.).rg,green),soilMix)*2.-1.;
      vec3 soilN=normalize(N+vec3(tangent.x,0.,tangent.y)*.86);
      wall=smoothstep(.01,.97,wall+wall*(1.-wall)*(rockP.b-props.b)*1.6);
      base=mix(soil,rockBase,wall);
      N=normalize(mix(soilN,rockN,wall));
      rough=mix(props.g,rockP.g,wall);
      cavity=mix(props.r,rockP.r,wall);
      base*=mix(.54+.52*growth,1.,wall)*mix(1.,.72,drain);
    #else
      base=rockBase;
      N=rockN;
      rough=rockP.g;
      cavity=rockP.r;
    #endif
  }
  float shadow=d<60. ? (1.-getShadowMask())*(1.-smoothstep(27.,56.,d)):0.;
  float occlusion=ao*ao*cavity*(.73+.54*patchiness);
  float moisture=wet*(1.-.33*rough);
  vec3 halfVector=normalize(sunlight-normalize(v));
  float spec=pow(max(0.,dot(N,halfVector)),mix(48.,12.,rough));
  float diffuse=max(0.,dot(N,sunlight));
  vec3 radiance=base*occlusion*(1.-moisture*.46);
  vec3 lit=radiance*(.45+.32*N.y+diffuse*(1.16-.74*cloud))*(1.-shadow*(.64-.32*cloud));
  lit+=vec3(.057,.061,.064)*spec*moisture*occlusion*(1.-shadow);
  lit*=daylight*daylight;
  lit+=radiance*lamp(wp)*vec3(.92,.74,.5);
  gl_FragColor=vec4(mix(film(lit),veil,air),1.);
}
