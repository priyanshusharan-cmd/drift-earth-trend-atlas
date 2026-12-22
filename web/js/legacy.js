// The atlas used to live on the home page. Links and bookmarks from that time
// carried the whole view after the #, so send them to the page it moved to.
(() => {
  const { hash, search } = location;
  if (/[#&]d=/.test(hash) || /^#(atlas|record|patterns|method)$/.test(hash) || /[?&]tour\b/.test(search)) location.replace(`atlas.html${search}${hash}`);
})();
