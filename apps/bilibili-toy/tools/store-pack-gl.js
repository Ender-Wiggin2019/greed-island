// Still-frame adaptation of the 2.0 cover's foil wrapper. Both halves use the
// same jagged seam in UV space. Only the torn strip curls away from the camera.
window.createFoilPack = function createFoilPack(print, foil) {
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 2793;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL 2 is required to render the foil pack");
  const program = gl.createProgram();
  function shader(kind, source) {
    const stage = gl.createShader(kind);
    gl.shaderSource(stage, source);
    gl.compileShader(stage);
    if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(stage));
    gl.attachShader(program, stage);
  }

  shader(gl.VERTEX_SHADER, `#version 300 es
    precision highp float;
    uniform bool strip;
    out vec2 uv;
    out float roll;

    void main() {
      // A 100 × 80 mesh, two triangles per cell.
      int id = gl_VertexID / 6, corner = gl_VertexID % 6;
      float u = (float(id % 100) + ((corner == 1 || corner >= 4) ? 1. : 0.)) * .01;
      float v = (float(id / 100) + ((corner == 2 || corner == 3 || corner == 5) ? 1. : 0.)) / 80.;
      float seam = .116 + .0031*sin(u*169.) + .0019*sin(u*482.) + .0034*sin(u*29.);
      uv = vec2(u, strip ? v * seam : mix(seam, 1., v));
      float x = u - .5, y = (uv.y - .5)*1.5;
      float body = smoothstep(.092, .195, uv.y)*(1. - smoothstep(.82, .924, uv.y));
      float crimp = sin(u*78. + cos(v*22.))*.0025 + sin(u*45. - v*30.)*.003;
      float z = .094*body*(1. - 4.*x*x) + crimp*(.3 + .7*smoothstep(.15, .39, abs(x)));
      float peel = smoothstep(0., .52, (strip ? .29 : 0.) - u + .016);
      if (strip) {
        y -= peel*(.06 + .18*(1. - u))*(.8 + .2*sin(13.*u - 9.));
        z += peel*(.14 + .12*sin(u*8. + 7.));
        x += peel*(.053 + .094*(1. - u));
      }
      float yaw = strip ? -.32 : -.25, pitch = -.045;
      float xx = cos(yaw)*x + sin(yaw)*z;
      float zz = cos(yaw)*z - sin(yaw)*x;
      float yy = y*cos(pitch) - sin(pitch)*zz;
      zz = sin(pitch)*y + cos(pitch)*zz;
      roll = crimp*25. + .75*x*body + yaw + peel*.1;
      gl_Position = vec4(xx/.666, -yy/.969, 0., 1. - zz*.36);
    }`);

  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D artwork, foil;
    in vec2 uv;
    in float roll;
    out vec4 result;
    float gloss(float x) { return exp(-x*x); }

    void main() {
      vec4 tex = texture(artwork, uv);
      if (tex.a < .01) discard;
      float mask = texture(foil, uv).a;
      float u = uv.x, v = uv.y;
      float edge = smoothstep(.254, .434, abs(u - .5));
      float seam = smoothstep(.424, .45, abs(v - .5));
      float warp = sin(70.*u + sin(14.*v)*1.3) + .45*sin(120.*u - 19.*v);
      float shade = 1. - .043*(u - .3) - .09*edge + .045*warp*edge + .021*cos(roll*7.);
      float soft = gloss((u - .165 + .012*sin(8.*v))*10.);
      float shoulder = gloss((u - .878 - .014*cos(12.*v))*34.);
      vec3 col = tex.rgb * shade;
      col += vec3(1., .952, .88)*(.044*soft + .058*shoulder + .009*mask);
      col += edge*vec3(.046, .045, .043)*gloss((roll + .3)*11.);
      col += seam*(.028*cos(v*705.) + .015*warp - .016);
      result = vec4(col*tex.a, tex.a);
    }`);

  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  function texture(name, image, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  }
  texture("artwork", print, 0);
  texture("foil", foil, 1);
  const strip = gl.getUniformLocation(program, "strip");
  return (isStrip) => {
    gl.uniform1i(strip, isStrip ? 1 : 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 100 * 80 * 6);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw new Error("Foil rendering failed");
    return canvas;
  };
};
