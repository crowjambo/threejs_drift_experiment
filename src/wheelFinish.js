export function wheelFinish(bmw) {
  bmw.traverse(({ material }) => {
    if (
      !material ||
      !['Diamond cut lip', 'Brushed aluminium'].includes(material.name)
    )
      return
    material.emissive.setHex(0)
    material.customProgramCacheKey = () => 'swing-' + material.name
    material.onBeforeCompile = (shader) => {
      const lip = material.name === 'Diamond cut lip'
      shader.vertexShader =
        'varying vec3 radial; varying vec3 vAxle;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vAxle = modelMatrix[0].xyz; radial = mat3(modelMatrix)*vec3(0.,position.yz);',
        )
      shader.fragmentShader =
        'varying vec3 radial; varying vec3 vAxle;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec3 n = inverseTransformDirection(normal,viewMatrix);
          vec3 eye = normalize(vViewPosition);
          float angle = abs(dot(eye,normal));
          float r = length(radial);
          vec3 arc = radial/max(.001,r);
          float sky = .5+.5*n.y;
          float highlight = pow(max(0.,dot(arc,normalize(vec3(.25,-1.,-.25)))),5.);
          float edge = smoothstep(.5,.96,angle);
          float light = .009 + .085*sky*sky + .018*edge;
          light += highlight*${lip ? '.18' : '.071'};
          light += .035*smoothstep(.03,.24,r);
          light *= 1.-.77*smoothstep(.02,.24,radial.y);
          light *= .46+.54*smoothstep(.024,.11,r);
          float graze = 1.-smoothstep(.52,.98,abs(dot(eye,normalize(mat3(viewMatrix)*vAxle))));
          outgoingLight = vec3(.79,.88,1.15)*light*(.74+1.15*graze) + min(totalSpecular*.21,vec3(.18)) + vec3(.008,.015,.037)*graze;
          #include <opaque_fragment>
        `,
        )
    }
  })
}
