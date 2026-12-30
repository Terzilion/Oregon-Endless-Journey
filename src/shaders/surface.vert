#include <common>
#include <shadowmap_pars_vertex>
varying vec2 uv0;
varying vec3 wp, face;
varying float ao;
#if KIND == 0
  attribute float cover;
#endif
void main(){
  vec4 worldPosition=vec4(position,1.);
  uv0=uv;
  face=normal;
  ao=1.;
  #if KIND == 4
    worldPosition=instanceMatrix*worldPosition;
    mat3 m=mat3(instanceMatrix);
    face=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
    ao=instanceColor.r*(.79+.21*smoothstep(-.44,.32,position.y));
  #elif KIND == 0
    ao=cover;
    if(face.y<0.) face=-face;
  #elif KIND == 3
    face=vec3(0.,1.,0.);
  #endif
  worldPosition=modelMatrix*worldPosition;
  wp=worldPosition.xyz;
  vec3 transformedNormal=mat3(viewMatrix)*face;
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
}
