import { DoubleSide, MeshLambertMaterial } from 'three'

export function woodland(mat) {
  const canopy = new MeshLambertMaterial({
    name: mat.name,
    map: mat.map,
    vertexColors: true,
    side: DoubleSide,
    shadowSide: DoubleSide,
    alphaTest: mat.alphaTest,
  })
  canopy.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
       vec3 leaf = diffuseColor.rgb;
       float value = dot(leaf, vec3(0.21, 0.72, 0.07));
       float cluster = smoothstep(0.019, 0.036, value);
       float tip = smoothstep(0.063, 0.088, value);
       float bark = smoothstep(0.72, 1.03, leaf.r / max(leaf.g, 0.001));
       vec3 pigment = mix(vec3(0.010, 0.014, 0.029), vec3(0.017, 0.037, 0.055), cluster);
       pigment += tip * vec3(0.026, 0.038, 0.046);
       vec3 wood = vec3(0.018, 0.015, 0.027) + leaf * vec3(0.21, 0.26, 0.37);
       wood.b += 0.019 * tip;
       pigment = mix(pigment, wood, bark);
       diffuseColor.rgb = pigment;
       totalEmissiveRadiance = pigment * 0.48;`,
      )
      .replace(
        // The exporter gives both sides of each intersecting tree card an upward normal.
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
       normal *= faceDirection;`,
      )
  }
  return canopy
}
