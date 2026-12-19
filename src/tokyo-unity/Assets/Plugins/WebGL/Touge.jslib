// WebGL 2 scene transport. No network resources or callbacks outside the
// local page. Unity owns the GL objects, camera and all render passes.
mergeInto(LibraryManager.library, {
  TougeRead: function(ptr, capacity) {
    return window.__touge.frame(HEAPF32,ptr>>>2,capacity);
  },
  TougePresent: function() {
    window.__touge.rendered();
  },
  TougeCopy: function(id, vertices, indices) {
    // Null is the native signal that the dynamic index buffer is resident.
    window.__touge.mesh(id,vertices>>>2,indices ? indices>>>2 : -1,HEAPF32,HEAPU32);
  },
  TougeSize: function(id) {
    var source=window.__touge.getImage(id);
    return source ? (source.width * 65536 + source.height) : 0;
  },
  TougeImage: function(id,handle,mip) {
    var source=window.__touge.getImage(id);
    if (!source || !GL.textures[handle]) return 0;
    var prev=GLctx.getParameter(GLctx.TEXTURE_BINDING_2D);
    var flip=GLctx.getParameter(GLctx.UNPACK_FLIP_Y_WEBGL);
    var pm=GLctx.getParameter(GLctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    var unpack=GLctx.getParameter(GLctx.PIXEL_UNPACK_BUFFER_BINDING);
    GLctx.bindBuffer(GLctx.PIXEL_UNPACK_BUFFER,null);
    GLctx.bindTexture(GLctx.TEXTURE_2D,GL.textures[handle]);
    GLctx.pixelStorei(GLctx.UNPACK_FLIP_Y_WEBGL,false);
    GLctx.pixelStorei(GLctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    GLctx.texSubImage2D(GLctx.TEXTURE_2D,0,0,0,GLctx.RGBA,GLctx.UNSIGNED_BYTE,source);
    if(mip) GLctx.generateMipmap(GLctx.TEXTURE_2D);
    GLctx.pixelStorei(GLctx.UNPACK_FLIP_Y_WEBGL,flip);
    GLctx.pixelStorei(GLctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,pm);
    GLctx.bindTexture(GLctx.TEXTURE_2D,prev);
    GLctx.bindBuffer(GLctx.PIXEL_UNPACK_BUFFER,unpack);
    return 1;
  }
});
