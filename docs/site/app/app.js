{
  const colors = ["s1", "s2", "s3", "s4", "s5", "t1", "t2", "t3", "div", "brand", "nav", "navt", "high", "on", "stroke", "tab", "tabt", "plus", "link", "blue", "orange", "red", "line", "btn", "sbd", "avatar", "low", "top", "fade", "fabric", "forge", "neoforge", "quilt"]
  const themes = {
    "app": '16181c 1d1f23 27292e 34363c 42444a ffffff b0bac5 96a2b0 34363c 1bd96a 1bd96a40 1bd96a 1bd96a40 000000 0e6d35 235e40 1bd96a c78aff 4f9cff 4f9cff ffa347 ff496e 9bffa014 ffffff14 c1bed11f ffffff26 0e231333 3789491a 171d1e dbb69b 959eef f99e6b c796f9',
    "nord": '242933 2a303c 2e3440 3b4252 434c5e eceff4 d8dee9 a5afc0 3b4252 88c0d0 88c0d026 88c0d0 88c0d026 2e3440 446068 40505d 88c0d0 b48ead 81a1c1 81a1c1 da957e bf616a c4e0e814 ffffff14 c1bed11f ffffff26 161f2133 5679831a 21272f dbb69b a1a9f1 f99e6b c999f9',
    "dracula": '191a21 21222c 282a36 343746 44475a f8f8f2 e0e0da a9adc4 343746 bd93f9 bd93f921 bd93f9 bd93f921 282a36 5f4a7d 443e5b bd93f9 ff79c6 8be9fd 8be9fd ffb86c ff5555 dec9fc14 ffffff14 c1bed11f ffffff26 1e182833 775d9d1a 1a1a22 dbb69b 959eef f99e6b c796f9',
    "catppuccin-mocha": '11111b 181825 1e1e2e 313244 45475a cdd6f4 bac2de a6adc8 313244 cba6f7 cba6f740 cba6f7 cba6f740 11111b 66537c 52476a cba6f7 cba6f7 89b4fa 89b4fa fab387 f38ba8 e5d3fb14 ffffff14 c1bed11f ffffff26 201b2833 80699c1a 14131e dbb69b 959eef f99e6b c796f9',
    "gruvbox-dark": '1d2021 232627 282828 3c3836 504945 fbf1c7 ebdbb2 bdae93 3c3836 fabd2f fabd2f40 fabd2f fabd2f40 282828 7d5f18 67552a fabd2f d3869b 83a598 83a598 fe8019 fb4934 fdde9714 ffffff14 c1bed11f ffffff26 281e0833 9e771e1a 1f201c dbb69b 959eef f99e6b c796f9',
    "cherry-grove": 'f3dde4 f8e7ec fdf2f5 fff8fa ecc9d4 3d1f2b 55303f 795161 ecc9d4 d94f82 d94f82 ffffff d94f8240 ffffff 8d3355 f2c1d2 93395b 9b5bc4 3261a3 3261a3 d9733a c8324f 41182726 ffffff80 a1a1a159 0000001a d94f821a d94f8212 f0cfda 82746a 5b6197 d18257 875eaf',
  }
  const light = ["cherry-grove"]
  const icons = {
    bolt: '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"/>',
    up: '<path d="m5 12 7-7 7 7M12 19V5"/>',
    warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    right: "<path d=\"m9 18 6-6-6-6\"/>",
    left: "<path d=\"m15 18-6-6 6-6\"/>",
    down: "<path d=\"m6 9 6 6 6-6\"/>",
    newgroup: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M8 12h8\"/><path d=\"M12 8v8\"/>",
    clock: "<path d=\"M12 6v6l2.422 1.211\"/><path d=\"m18 21-3-3\"/><path d=\"m21 18-3 3v-6\"/><path d=\"M21.83 13.849a10 10 0 1 0-8.565 8.073\"/>",
    updown: "<path d=\"m7 15 5 5 5-5\"/><path d=\"m7 9 5-5 5 5\"/>",
    tree: "<path d=\"M8 5h13\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"M3 10a2 2 0 0 0 2 2h3\"/><path d=\"M3 5v12a2 2 0 0 0 2 2h3\"/>",
    filter: "<path d=\"M13.354 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14v6a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341l1.218-1.348\"/><path d=\"M16 6h6\"/><path d=\"M19 3v6\"/>",
    bug: "<path d=\"M12 20v-9\"/><path d=\"M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M21 21a4 4 0 0 0-3.81-4\"/><path d=\"M21 5a4 4 0 0 1-3.55 3.97\"/><path d=\"M22 13h-4\"/><path d=\"M3 21a4 4 0 0 1 3.81-4\"/><path d=\"M3 5a4 4 0 0 0 3.55 3.97\"/><path d=\"M6 13H2\"/><path d=\"m8 2 1.88 1.88\"/><path d=\"M9 7.13V6a3 3 0 1 1 6 0v1.13\"/>",
    terminal: "<path d=\"m7 11 2-2-2-2\"/><path d=\"M11 13h4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/>",
    copy: "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>",
    network: "<rect x=\"16\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"2\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"6\" rx=\"1\"/><path d=\"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3\"/><path d=\"M12 12V8\"/>",
    forge: "<path d=\"M7 10H6a4 4 0 0 1-4-4 1 1 0 0 1 1-1h4\"/><path d=\"M7 5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1 7 7 0 0 1-7 7H8a1 1 0 0 1-1-1z\"/><path d=\"M9 12v5\"/><path d=\"M15 12v5\"/><path d=\"M5 20a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3 1 1 0 0 1-1 1H6a1 1 0 0 1-1-1\"/>",
    neoforge: "<path d=\"M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7s4.72.23 6.5 2.23A9 9 0 0 1 12 5\"/><path d=\"M8 14v.5\"/><path d=\"M16 14v.5\"/><path d=\"M11.25 16.25h1.5L12 17z\"/>",
    swords: "<path d=\"m13 19 6-6\"/><path d=\"M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5\"/><path d=\"m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586\"/><path d=\"m16 16 4 4\"/><path d=\"m19 21 2-2\"/><path d=\"m5 14 4 4\"/><path d=\"m5 21-2-2\"/><path d=\"M7.5 16.5 4 20\"/>",
    carrot: "<path d=\"M15 16a1 1 0 0 0-7-7q-4 4-5.987 12.385a.5.5 0 0 0 .602.602Q11 20 15 16l-3-3\"/><path d=\"M15 9q4 4 7 0-3-4-7 0 4-4 0-7-4 3 0 7\"/><path d=\"m8 15-2.58-2.58\"/>",
    license: "<path d=\"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20\"/><path d=\"M8 11h8\"/><path d=\"M8 7h6\"/>",
    bell: "<path d=\"M10.268 21a2 2 0 0 0 3.464 0\"/><path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\"/>",
    adduser: "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><line x1=\"19\" x2=\"19\" y1=\"8\" y2=\"14\"/><line x1=\"22\" x2=\"16\" y1=\"11\" y2=\"11\"/>",
    list: "<line x1=\"10\" x2=\"21\" y1=\"6\" y2=\"6\"/><line x1=\"10\" x2=\"21\" y1=\"12\" y2=\"12\"/><line x1=\"10\" x2=\"21\" y1=\"18\" y2=\"18\"/><path d=\"M4 6h1v4\"/><path d=\"M4 10h2\"/><path d=\"M6 18H4c0-1 2-2 2-3s-1-1.5-2-1\"/>",
    sort: "<path d=\"m21 16-4 4-4-4\"/><path d=\"M17 20V4\"/><path d=\"m3 8 4-4 4 4\"/><path d=\"M7 4v16\"/>",
    history: "<path d=\"M3 3v5h5\"/><path d=\"M3.05 13A9 9 0 1 0 6 5.3L3 8\"/><path d=\"M12 7v5l4 2\"/>",
    more: "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"5\" r=\"1\"/><circle cx=\"12\" cy=\"19\" r=\"1\"/>",
    building: "<path d=\"M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z\"/><path d=\"M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2\"/><path d=\"M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2\"/><path d=\"M10 6h4M10 10h4M10 14h4M10 18h4\"/>",
    ban: "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"4.93\" x2=\"19.07\" y1=\"4.93\" y2=\"19.07\"/>",
    drive: "<line x1=\"22\" x2=\"2\" y1=\"12\" y2=\"12\"/><path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/><line x1=\"6\" x2=\"6.01\" y1=\"16\" y2=\"16\"/><line x1=\"10\" x2=\"10.01\" y1=\"16\" y2=\"16\"/>",
    dots: "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/><circle cx=\"5\" cy=\"12\" r=\"1\"/>",
    box: "<path d=\"M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z\"/><polyline points=\"3.29 7 12 12 20.71 7\"/><line x1=\"12\" x2=\"12\" y1=\"22\" y2=\"12\"/>",
    chat: "<line x1=\"6\" x2=\"10\" y1=\"11\" y2=\"11\"/><line x1=\"8\" x2=\"8\" y1=\"9\" y2=\"13\"/><line x1=\"15\" x2=\"15.01\" y1=\"12\" y2=\"12\"/><line x1=\"18\" x2=\"18.01\" y1=\"10\" y2=\"10\"/><path d=\"M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z\"/>",
    download: "<path d=\"M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4\"/>",
    save: '<path d="M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5"/>',
    heart: "<path d=\"M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z\"/>",
    monitor: "<path d=\"M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z\"/>",
    calendar: "<path d=\"M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z\"/>",
    play: "<polygon points=\"5 3 19 12 5 21 5 3\"></polygon>",
    settings: "<circle cx=\"12\" cy=\"12\" r=\"3\"></circle><path d=\"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z\"></path>",
    compass: "<circle cx=\"12\" cy=\"12\" r=\"10\"></circle><polygon points=\"16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76\"></polygon>",
    server: "<rect x=\"2\" y=\"2\" width=\"20\" height=\"8\" rx=\"2\" ry=\"2\"></rect><rect x=\"2\" y=\"14\" width=\"20\" height=\"8\" rx=\"2\" ry=\"2\"></rect><line x1=\"6\" y1=\"6\" x2=\"6.01\" y2=\"6\"></line><line x1=\"6\" y1=\"18\" x2=\"6.01\" y2=\"18\"></line>",
    plus: "<line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\"></line><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"></line>",
    minus: "<line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"></line>",
    square: "<path d=\"M21 3H3v18h18V3Z\"/>",
    x: "<path transform=\"scale(1.2)\" fill=\"currentcolor\" stroke=\"none\" d=\"M4.293 4.293a1 1 0 0 1 1.414 0L10 8.586l4.293-4.293a1 1 0 1 1 1.414 1.414L11.414 10l4.293 4.293a1 1 0 0 1-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 0 1-1.414-1.414L8.586 10 4.293 5.707a1 1 0 0 1 0-1.414z\"/>",
    globe: "<circle cx=\"12\" cy=\"12\" r=\"10\"></circle><line x1=\"2\" y1=\"12\" x2=\"22\" y2=\"12\"></line><path d=\"M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z\"></path>",
    house: "<path d=\"M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"></path><polyline points=\"9 22 9 12 15 12 15 22\"></polyline>",
    dollar: "<line x1=\"12\" y1=\"2\" x2=\"12\" y2=\"22\"></line><path d=\"M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6\"></path>",
    sliders: "<line x1=\"4\" y1=\"21\" x2=\"4\" y2=\"14\"></line><line x1=\"4\" y1=\"10\" x2=\"4\" y2=\"3\"></line><line x1=\"12\" y1=\"21\" x2=\"12\" y2=\"12\"></line><line x1=\"12\" y1=\"8\" x2=\"12\" y2=\"3\"></line><line x1=\"20\" y1=\"21\" x2=\"20\" y2=\"16\"></line><line x1=\"20\" y1=\"12\" x2=\"20\" y2=\"3\"></line><line x1=\"1\" y1=\"14\" x2=\"7\" y2=\"14\"></line><line x1=\"9\" y1=\"8\" x2=\"15\" y2=\"8\"></line><line x1=\"17\" y1=\"16\" x2=\"23\" y2=\"16\"></line>",
    library: "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"></path><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"></path>",
    external: "<path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"></path><polyline points=\"15 3 21 3 21 9\"></polyline><line x1=\"10\" y1=\"14\" x2=\"21\" y2=\"3\"></line>",
    code: "<polyline points=\"16 18 22 12 16 6\"></polyline><polyline points=\"8 6 2 12 8 18\"></polyline>",
    book: "<path d=\"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z\"></path><path d=\"M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z\"></path>",
    commit: "<circle cx=\"12\" cy=\"12\" r=\"4\"></circle><line x1=\"1.05\" y1=\"12\" x2=\"7\" y2=\"12\"></line><line x1=\"17.01\" y1=\"12\" x2=\"22.96\" y2=\"12\"></line>",
    bookmark: "<path d=\"M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\"></path>",
    expand: "<polyline points=\"15 3 21 3 21 9\"></polyline><polyline points=\"9 21 3 21 3 15\"></polyline><line x1=\"21\" y1=\"3\" x2=\"14\" y2=\"10\"></line><line x1=\"3\" y1=\"21\" x2=\"10\" y2=\"14\"></line>",
    fabric: "<path d=\"m13.5 3.2 7.3 7.3-9.7 9.7a1.8 1.8 0 0 1-2.5 0l-4.8-4.8a1.8 1.8 0 0 1 0-2.5zM10.5 6.2l7.3 7.3\"/>",
    quilt: "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><path d=\"m17.5 12.8 4.7 4.7-4.7 4.7-4.7-4.7z\"/>",
    search: "<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"m21 21-6-6\"/>",
    wide: "<path d=\"m19 9-7 7-7-7\"/>",
    upgrade: "<path d=\"M9 19h6M9 15v-3H5l7-7 7 7h-4v3z\"/>",
    check: "<path d=\"M20 6L9 17l-5-5\"/>",
    swap: "<path d=\"M8 3 4 7l4 4\"/><path d=\"M4 7h16\"/><path d=\"m16 21 4-4-4-4\"/><path d=\"M20 17H4\"/>",
    trash: "<polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/><path d=\"M10 11v6M14 11v6\"/>",
    az: "<path d=\"m3 16 4 4 4-4\"/><path d=\"M7 20V4\"/><path d=\"M20 8h-5\"/><path d=\"M15 10V6.5a2.5 2.5 0 0 1 5 0V10\"/><path d=\"M15 14h5l-5 6h5\"/>",
    refresh: "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>",
    timer: "<path d=\"M10 2h4M12 14l3-3\"/><circle cx=\"12\" cy=\"14\" r=\"8\"/>",
    played: "<path d=\"M12 6v6l4 2\"/><circle cx=\"12\" cy=\"12\" r=\"10\"/>",
    boxes: "<path d=\"M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z\"/><path d=\"m7 16.5-4.74-2.85\"/><path d=\"m7 16.5 5-3\"/><path d=\"M7 16.5v5.17\"/><path d=\"M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z\"/><path d=\"m17 16.5-5-3\"/><path d=\"m17 16.5 4.74-2.85\"/><path d=\"M17 16.5v5.17\"/><path d=\"M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z\"/><path d=\"M12 8 7.26 5.15\"/><path d=\"m12 8 4.74-2.85\"/><path d=\"M12 13.5V8\"/>",
    folder: "<path d=\"m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2\"/>",
    photo: "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"/>",
    pen: "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4\"/>",
    alert: "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 8v4M12 16h.01\"/>",
    grid: "<path d=\"M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z\"/>",
    lines: "<path d=\"M3 14h7v7H3zM3 3h7v7H3zM14 4h7M14 9h7M14 15h7M14 20h7\"/>",
    compare: "<path d=\"M4 4h5v16H4zM15 4h5v16h-5zM12 2v20\"/>",
    copylist: "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2M12 13h6M12 17h6\"/>",
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    panel: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M12 3v18M8 9l-2 3 2 3\"/>",
  }

  const base = new URL('images/', document.currentScript.src)
  const picture = (name) => new URL(name, base).href
  const icon = (name, size = 20, more = '') => `<svg class="i ${more}" width="${size}" height="${size}" viewBox="0 0 24 24">${icons[name]}</svg>`
  const sliders = '<svg class="i full" width="24" height="24" viewBox="0 0 24 24"><path d="M3 4H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 5a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM21 11H9.899a5 5 0 0 1 0 2H21a1 1 0 0 0 0-2zM2 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM3 18H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 19a3 3 0 1 1 6 0a3 3 0 1 1-6 0z"/></svg>'
  const image = (name, more = '') => `<img src="${picture(name)}" alt="" ${more}>`

  const instances = [
    ['lantern', 'Lantern Valley', 'Fabric 26.4.1', '2 hours ago'],
    ['deep', 'Deep and Down', 'NeoForge 1.21.1', '26 hours ago'],
    ['sky', 'Skyport', 'Fabric 26.3', '3 days ago'],
    ['winter', 'Winter World', 'Forge 1.20.1', '8 days ago'],
    ['build', 'Create with Friends', 'Fabric 26.4.1', '14 days ago'],
    ['test', 'Shader Test', 'Fabric 26.4', '20 days ago'],
  ]
  const friends = ['mossy_fox', 'pixelwren', 'cobalt_owl']
  const news = [
    ['n0', 'The winter update is here', 'New biomes and a lot of snow.', 'December 18, 2026'],
    ['n1', 'Ten modpacks for long evenings', 'Our picks for the holidays.', 'December 11, 2026'],
  ]
  const mods = [
    ['r-fabric', 'Fabric API', 'modmuss50', 'Lightweight and modular API providing common hooks and intercompatibility measures utilized by mods using the Fabric toolchain.', ['any', 'Library', 'fabric'], '305.23M', '38.8K', '5 days ago', 'n1', ['i-sky', 'i-winter']],
    ['r-sodium', 'Sodium', 'CaffeineMC', 'A high-performance rendering engine replacement for Minecraft, which greatly improves frame rates and reduces micro-stutter.', ['client', 'Optimization', 'fabric', 'neoforge', 'quilt'], '267.51M', '43.9K', '15 days ago', 'n0', ['i-lantern']],
    ['r-iris', 'Iris Shaders', 'coderbot', 'A modern shader pack loader for Minecraft intended to be compatible with existing OptiFine shader packs', ['client', 'Decoration', 'Optimization', 'fabric', 'neoforge', '+1'], '204.29M', '31.5K', '5 days ago', 'i-build', ['n0', 'i-test']],
    ['r-culling', 'Entity Culling', 'tr7zw', 'Using async path-tracing to hide Block-/Entities that are not visible', ['client', 'Optimization', 'fabric', 'forge', 'neoforge', '+2'], '201.77M', '18.8K', '14 days ago', 'i-deep'],
  ]
  const shelf = [
    ...mods.slice(0, 2),
    ['bug', 'Moth Lamps', 'cobalt_owl', 'Lamps that moths gather around at night.', ['any', 'Decoration', 'fabric'], '412', '9', '3 days ago', 'i-winter'],
    ['house', 'Warm Roofs', 'mossy_fox', 'Roofs of thatch, clay and slate for your village.', ['any', 'Decoration', 'fabric', 'neoforge'], '8,310', '86', '11 days ago', 'i-sky'],
    mods[2],
    ['book', 'Page Turner', 'mossy_fox', 'Turn the pages of a book with the mouse wheel.', ['client', 'Utility', 'fabric'], '64.2K', '731', '6 days ago', 'i-lantern'],
    mods[3],
  ]
  const countOf = (text) => parseFloat(text.replace(',', '')) * ({ K: 1e3, M: 1e6 }[text.at(-1)] ?? 1)
  const found = [
    ['c-create', 'Create', '29.26M'],
    ['c-steam', "Create: Steam 'n' Rails", '13.93M'],
    ['c-crafts', 'Create Crafts &amp; Additions', '11.96M'],
    ['c-copycats', 'Create: Copycats+', '11.78M'],
    ['c-fabric', 'Create Fabric', '11.14M'],
    ['c-aero', 'Create Aeronautics', '10.28M'],
  ]
  const content = [
    { name: 'Acorn Lib', sign: 'library', by: 0, on: true, needed: 2, size: 212, version: '2.1.4', next: '2.1.5', build: 'acorn-lib-*.jar' },
    { name: 'Carrot Stew', sign: 'carrot', by: 1, note: 'Eats my fps', only: '26.3', size: 1400, version: '1.6.0+26.3', next: '1.7.1+26.4.1', build: 'carrotstew-*.jar' },
    { name: 'Moth Lamps', sign: 'bug', by: 2, on: true, only: '26.4', size: 864, version: '26.4-0.9.2', next: '26.4.1-0.9.3', build: 'mothlamps-*.jar' },
    { name: 'Odd Compass', sign: 'compass', by: 1, needed: 1, only: '26.4', size: 96, version: '3.0.0-fabric', next: '3.0.1-fabric', build: 'odd-compass-*.jar' },
    { name: 'Page Turner', sign: 'book', by: 0, on: true, only: '26.4', size: 318, version: '26.4-1.2.0', build: 'pageturner-*.jar' },
    { name: 'Stone Duels', sign: 'swords', by: 2, only: '26.3', size: 2100, version: '26.3-4.2', next: '26.4.1-4.3', build: 'stoneduels-*.jar' },
    { name: 'Warm Roofs', sign: 'house', by: 0, on: true, size: 540, version: '1.0.7', next: '1.0.8', build: 'warm-roofs-*.jar' },
  ]
  const updates = content.filter((c) => c.next)
  const kinds = { Mods: 'content', 'Resource Packs': 'packs', 'Data Packs': '', Shaders: 'shaders' }
  const counts = { Mods: content.length, 'Resource Packs': 4, Shaders: 2 }
  const sized = (size) => (size < 1000 ? `${size} KB` : `${(size / 1000).toFixed(1)} MB`)
  const runs = '26.4.1'
  const loaders = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }
  const places = { any: ['globe', 'Client or server'], client: ['monitor', 'Client'], own: ['monitor', 'Client-side'] }
  const plate = '<i class="p"></i>'
  const tag = (name) => (loaders[name] ? `<span class="tag as-${name}">${icon(name, 16)}${loaders[name]}</span>` : places[name] ? `<span class="tag">${icon(places[name][0], 16)}${places[name][1]}</span>` : `<span class="tag flat">${name}</span>`)
  const chip = (name, sign, ban = true) => `<span class="chip">${plate}<span class="sign as-${sign}">${icon(sign, 16)}</span><span class="name">${name}${ban ? `<i>${icon('ban', 16)}</i>` : ''}</span></span>`
  const field = (text, more = '', act = '') => `<span class="field ${more}"${act && ` data-do="${act}"`}>${plate}${icon('search')}${text}</span>`

  const pack = window.modpack
  const kind = { required: 'Required', optional: 'Optional', embedded: 'Embedded' }
  const rank = Object.keys(kind)
  const sheet = picture('f-icons.webp')
  const mark = ({ project: { icon_url: n } }) => (n < 0 ? `<span class="face">${icon('box', 24)}</span>` : `<i class="tile" data-n="${n}"></i>`)
  const deep = (n) => (n.type ? kind[n.type] + (n.depth > 1 ? `, ${n.depth} levels deep` : '') : 'This project')
  const needs = pack.nodes.filter((n) => n.depth === 1)
  const tree = [...pack.nodes].sort((a, b) => a.depth - b.depth || rank.indexOf(a.type) - rank.indexOf(b.type) || a.name.localeCompare(b.name))

  const graph = () => `<svg class="modranth-dependencies-graph"></svg>
<div class="picked"></div>
<div class="zoom">${['minus', 'plus', 'expand'].map((n) => `<span class="key" data-zoom="${n}">${icon(n)}</span>`).join('')}</div>`

  const bars = () => `
<div class="bar">
  <b class="logo">Modrinth App</b>
  <span class="round back">${icon('left')}</span><span class="round">${icon('right')}</span>
  <div class="crumbs">
    <span data-page="home">${icon('play')}<b>Home</b></span>
    <span data-page="discover">${icon('compass')}<b>Discover mods</b></span>
    <span data-page="project">${icon('play')}Home${icon('right', 20, 'next')}${image('f-pack.webp')}<b>Fabulously Optimized</b></span>
    ${['instance', 'sky', 'winter'].map((name, n) => `<span data-page="${name}">${image(`i-${n ? name : 'lantern'}.webp`)}<b>${instances[[0, 2, 3][n]][1]}</b></span>`).join('')}
    <span data-page="add">${image('i-lantern.webp')}Lantern Valley${icon('right', 20, 'next')}${icon('compass')}<b>Discover mods</b></span>
  </div>
  <span class="bell">${icon('bell')}</span>
  <span class="state"><i></i><span>No instances running</span></span>
</div>
<div class="nav">
  <span class="to" data-to="home">${icon('play', 24, 'shift')}</span>
  <span class="to" data-to="discover">${icon('compass', 24)}</span>
  <span class="to off-able" data-of="hosting-promo">${icon('server', 24)}</span>
  <i class="rule"></i>
  ${instances.map(([id], n) => `<span class="to" data-inst="${id}"${{ lantern: ' data-to="instance"', sky: ' data-to="sky"', winter: ' data-to="winter"' }[id] ?? ''}>${image(`i-${id}.webp`)}</span>`).join('')}
  <i class="rule two"></i>
  <span class="to">${icon('plus', 24)}</span>
  <div class="low"><span class="to ours">${sliders}<span class="tip">Modranth</span></span><span class="to" data-do="settings">${icon('settings', 24)}</span><span class="to me">${image('me.png')}</span></div>
</div>`

  const home = () => `
<div class="page" data-page="home">
  <h2>Jump in ${icon('wide', 20, 'up')}</h2>
  <div class="jump">
    ${instances.slice(0, 5).map(([id, name, version, played]) => `<div class="row" data-inst="${id}">${plate}${image(`i-${id}.webp`)}<div><b>${name}</b><span>${version}<i></i>${played}</span></div><span class="go">${icon('play')}Play</span><span class="dots" data-do="entry:${id}">${icon('more')}</span></div>`).join('')}
  </div>
  <div class="grip"></div>
  <h2>Library</h2>
  <div class="tools"><div class="tabs"><b>Installed</b><span>Cloud</span></div><span class="space"></span><span class="ghost">${icon('newgroup')}New group</span><span class="go">${icon('plus')}New instance</span></div>
  <div class="tools second">${field('Search 6 instances...', 'finder', 'find')}<span class="pick">${icon('clock')}Last played${icon('updown')}</span><span class="pick">${icon('tree')}Custom group${icon('updown')}</span></div>
  <span class="ghost small">${icon('filter', 16)}Add filter</span>
</div>`

  const modCard = ([p, name, by, text, tags, downloads, follows, time, shot, more], deal) => `<div class="mod" data-count="${countOf(downloads)}">${plate}<span class="shot">${image(`${shot}.webp`)}${more ? `<button type="button" aria-label="Previous picture" disabled>${icon('left', 16)}</button><button type="button" aria-label="Next picture">${icon('right', 16)}</button><span class="where">${[shot, ...more].map((_, n) => `<i${n ? '' : ' class="now"'}></i>`).join('')}</span>` : ''}</span>${icons[p] ? glyph({ sign: p }, 64) : image(`${p}.webp`)}<div class="what"><div><b>${name}</b><span>by ${by}${by === 'CaffeineMC' ? icon('external', 16) : ''}</span></div><p>${text}</p></div><div class="tags">${tags.map(tag).join('')}</div><div class="deal"><span class="mark">${icon('bookmark')}</span>${deal}<div class="numbers">${icon('download')}<span>${downloads}</span>${icon('heart')}<span>${follows}</span></div><div class="time">${icon('history')}${time}</div></div></div>`
  const searchTools = (text, last, looks = '') => `<div class="tools second wraps">${field(text)}<div class="ends"><span class="pick">${icon('list')}20${icon('updown')}</span><span class="pick">${icon('sort')}Relevance${icon('updown')}</span><span class="pick least" data-do="least">${icon('save')}<b>Any</b>${icon('updown')}</span>${looks}<span class="pager"><b>1</b><span>2</span>${icon('dots', 16)}<span class="total">${last}</span><span>${icon('right')}</span></span></div></div>`
  const discover = () => `
<div class="page" data-page="discover">
  <div class="tabs kinds"><span>Modpacks</span><b>Mods</b><span>Resource Packs</span><span>Data Packs</span><span>Shaders</span><span>Servers</span></div>
  ${searchTools('Search mods...', 4065, `<span class="ghost ball looks">${icon('lines')}${icon('grid')}</span>`)}
  <div class="mods">${shelf.map((mod) => modCard(mod, `<span class="add-to">${icon('plus')}Add to an instance</span>`)).join('')}</div>
</div>`

  const project = () => `
<div class="page" data-page="project">
  <div class="banner">${image('f-banner.webp', 'width="349" height="185"')}</div>
  <div class="head">
    ${image('f-pack.webp')}
    <div class="about"><h2>Fabulously Optimized</h2><p>Beautiful graphics, speedy performance and familiar features in a simple package. Deep Freeze alpha!</p>
      <div class="counts">${icon('download')}<span>20.4M downloads</span><i></i>${icon('heart')}<span>5.2K followers</span></div>
      <div class="tags">${['Lightweight', 'Multiplayer', 'Optimization'].map(tag).join('')}</div></div>
    <span class="go huge">${icon('download', 24)}Install</span><span class="dots huge">${icon('more', 24)}</span>
    <div class="chart"><svg width="164.72" height="36" viewBox="0 0 176 36" preserveAspectRatio="none"><path class="area" d="M0 29.64L1.98 25.35L3.96 31.23L5.93 35.54L7.91 35.99L9.89 36L11.87 35.99L13.84 35.54L15.82 31.23L17.8 25.59L19.78 31.23L21.75 35.54L23.73 35.97L25.71 35.08L27.69 26.01L29.66 10.42L31.64 16.06L33.62 30.32L35.6 35.52L37.57 35.99L39.55 36L41.53 36L43.51 35.99L45.48 35.54L47.46 31.23L49.44 25.59L51.42 31.23L53.39 35.54L55.37 35.99L57.35 36L59.33 36L61.3 36L63.28 36L65.26 35.98L67.24 35.09L69.21 26.47L71.19 15.18L73.17 26.47L75.15 35.09L77.12 35.98L79.1 36L81.08 36L83.06 36L85.03 36L87.01 36L88.99 36L90.97 36L92.94 35.99L94.92 35.54L96.9 31.23L98.88 25.59L100.85 31.23L102.83 35.54L104.81 35.99L106.79 36L108.76 36L110.74 36L112.72 36L114.7 36L116.67 36L118.65 36L120.63 36L122.61 35.99L124.58 35.54L126.56 31.23L128.54 25.59L130.52 31.23L132.49 35.54L134.47 35.98L136.45 35.54L138.43 31.23L140.4 25.59L142.38 31.23L144.36 35.08L146.34 30.77L148.31 20.83L150.29 20.83L152.27 30.78L154.25 35.52L156.22 35.53L158.2 31.23L160.18 25.56L162.16 29.85L164.13 20.79L166.11 0L168.09 11.3L170.07 29.86L172.04 35.51L174.02 35.99L176 36V36H0Z"/><path class="line" d="M0 29.64L1.98 25.35L3.96 31.23L5.93 35.54L7.91 35.99L9.89 36L11.87 35.99L13.84 35.54L15.82 31.23L17.8 25.59L19.78 31.23L21.75 35.54L23.73 35.97L25.71 35.08L27.69 26.01L29.66 10.42L31.64 16.06L33.62 30.32L35.6 35.52L37.57 35.99L39.55 36L41.53 36L43.51 35.99L45.48 35.54L47.46 31.23L49.44 25.59L51.42 31.23L53.39 35.54L55.37 35.99L57.35 36L59.33 36L61.3 36L63.28 36L65.26 35.98L67.24 35.09L69.21 26.47L71.19 15.18L73.17 26.47L75.15 35.09L77.12 35.98L79.1 36L81.08 36L83.06 36L85.03 36L87.01 36L88.99 36L90.97 36L92.94 35.99L94.92 35.54L96.9 31.23L98.88 25.59L100.85 31.23L102.83 35.54L104.81 35.99L106.79 36L108.76 36L110.74 36L112.72 36L114.7 36L116.67 36L118.65 36L120.63 36L122.61 35.99L124.58 35.54L126.56 31.23L128.54 25.59L130.52 31.23L132.49 35.54L134.47 35.98L136.45 35.54L138.43 31.23L140.4 25.59L142.38 31.23L144.36 35.08L146.34 30.77L148.31 20.83L150.29 20.83L152.27 30.78L154.25 35.52L156.22 35.53L158.2 31.23L160.18 25.56L162.16 29.85L164.13 20.79L166.11 0L168.09 11.3L170.07 29.86L172.04 35.51L174.02 35.99L176 36"/></svg><span class="tip">18 releases in the last 90 days</span></div>
    <hr>
  </div>
  <div class="pills"><span class="now" data-leaf="story" data-do="leaf:story">Description</span><span class="inside" data-leaf="inside" data-do="leaf:inside">Content<span class="many">43</span></span><span>Versions</span><span class="changelog">Changelog</span><span>Gallery</span></div>
  <div class="story leaf now" data-leaf="story">${plate}<div class="badges"><b>${icon('download', 16)}How to install</b><b>Discord</b><b>Rate</b></div><p>A simple Minecraft modpack focusing on performance and graphics enhancements.</p>
    <p><em>By using this modpack, <a>you agree to the following disclaimers</a>.</em></p>
    <h3>Performance</h3><p>Fabulously Optimized is faster than competing game clients, thanks to <a>modern performance mods</a> like Sodium, Lithium, and others. The bundled mods have been carefully selected to be safe in your worlds and provide noticeable speed benefits on any device.</p>
    <h3>OptiFine parity</h3><p>Fabulously Optimized <a>supports most OptiFine features</a>, including shaders, connected textures, and zoom. If your resource pack states "OptiFine required," it will probably function here as well. <a>You can even get your own free cape!</a></p>
    <h3>Feels familiar</h3><p>Fabulously Optimized includes features that allow you to experience Minecraft just as you remember it, no matter what version you've used before. This means you can <a>use game controllers, play local worlds with friends, view advancements in a large window, and much more</a>.</p></div>
</div>`

  const glyph = (c, size) => `<span class="glyph as-${c.sign}">${icon(c.sign, size)}</span>`
  const tick = (on) => `<span class="tick ${on ? 'on' : ''}">${on ? icon('check', 18) : ''}</span>`
  const tools = [
    ['bolt', 'faster', 'make-faster', 'Make it faster', 'Add the speed mods that fit, or undo it'],
    ['up', 'newer', 'pack-ready', 'Newer Minecraft', 'See which of your mods are ready for a newer Minecraft'],
    ['compare', 'compare', 'compare-instances', 'Compare', 'See what another instance has and this one does not'],
    ['copylist', 'copy', 'copy-logs', 'Copy list', 'Copy the list of what is installed'],
    ['history', 'history', 'update-history', 'History', 'See what was updated and undo it'],
    ['bug', 'crash', 'crash-finder', 'Find a crash', 'Find the mod that crashes the game'],
  ]
  const pages = [['content packs shaders', 'boxes', 'Content'], ['files', 'folder', 'Files'], ['', 'photo', 'Screenshots'], ['worlds', 'play', 'Quickplay'], ['logs', 'terminal', 'Logs'], ['', 'adduser', 'Share']]
  const act = (leaf) => (leaf ? ` data-do="leaf:${leaf.split(' ')[0]}" data-leaf="${leaf}"` : '')
  const head = (id, name, version, hours, played) => `<div class="head mini">
    ${image(`i-${id}.webp`)}
    <div class="about"><h2>${name}</h2><div class="counts">${icon(version.split(' ')[0].toLowerCase())}<span>${version}</span><i></i>${icon('timer')}<span>${hours}</span><i></i><span class="when">${icon('played')}<span>${played}</span></span></div></div>
    <span class="m-plays"><span data-own="${id}"></span></span><span class="go huge play"${id === 'lantern' ? ' data-do="play"' : ''}>${icon('play')}Play</span><span class="go huge m-as" data-do="as">${icon('down')}</span><span class="dots huge gear"${id === 'winter' ? ' data-do="gear"' : ''}>${icon('settings', 24)}</span><span class="dots huge" data-do="more">${icon('more', 24)}</span>
    <hr>
  </div>`
  const pills = (lives) => `<div class="pills signs">${pages.map(([leaf, sign, name], n) => `<span class="${n ? '' : 'now'}"${lives ? act(leaf) : ''}>${icon(sign)}${name}</span>`).join('')}</div>`
  const kindLine = (now, count = {}, more = '') => `<div class="tools second"><div class="tabs">${Object.keys(kinds).map((kind) => `<span class="${kind === now ? 'now' : ''}"${count === counts ? act(kinds[kind]) : ''}>${kind}${count[kind] ? `<span class="count">${count[kind]}</span>` : ''}</span>`).join('')}</div><span class="space"></span>${more}<span class="go split"${count === counts ? ' data-do="add"' : ''}>${icon('plus')}Add content<i>${icon('down')}</i></span></div>`
  const searchLine = (text, extra) => `<div class="tools second">${field(text)}<span class="pick">${icon('az')}Name${icon('updown')}</span>${extra ?? `<span class="pick">${icon('tree')}No grouping${icon('updown')}</span><span class="ghost ball">${icon('newgroup')}</span>`}<span class="ghost ball">${icon('refresh')}</span></div>`
  const toolLine = (without) => `<div class="tools chosen"><span class="ghost small">${icon('download', 16)}Updates</span><span class="ghost small">${icon('history', 16)}Disabled</span><span class="ghost small">${icon('filter', 16)}Add filter</span><span class="space"></span>${tools.filter(([, name]) => !without.includes(name)).map(([sign, name, of, text, tip]) => `<span class="ghost small tool" data-do="tool:${name}" data-for="${of}">${icon(sign, 16)}<em><span>${text}</span></em><span class="tip">${tip}</span></span>`).join('')}</div>`
  const labels = (list) => `<div class="item labels">${plate}<div class="sum">${tick()}<b>Project</b></div><b>Version<em class="size">${sized(list.reduce((sum, c) => sum + c.size, 0))} in total</em></b><b class="acts">Actions</b><hr></div>`
  const item = (c) => `<div class="item${c.on ? '' : ' dim'}">${plate}<div class="sum">${tick()}<div class="what-mod">${c.tile ? `<i class="tile" data-n="${c.tile}" data-size="48"></i>` : glyph(c, 28)}<div><b>${c.name}</b>${c.only ? `<span class="only">Only for ${c.only}</span>` : ''}${c.needed ? `<span class="needed">Needed by ${c.needed} mod${c.needed > 1 ? 's' : ''}</span>` : ''}</div><span>${c.tile ? '' : image(`f${c.by}.png`)}<span>${friends[c.by] ?? c.by}</span>${c.note ? `<span class="memo">${icon('pen', 14)}<span>${c.note}</span></span>` : ''}</span></div></div><div class="build"><b>${c.version}</b><em class="size">${sized(c.size)}</em><span>${c.build.replace('*', c.version)}</span></div><div class="acts"><span class="new">${icon('download')}</span><span class="same">${icon('swap')}</span><i class="flick" data-do="flick"></i><span>${icon('trash')}</span><span class="row-dots" data-do="row">${icon('more')}</span></div><hr></div>`
  const itemList = (list) => `<div class="items">${labels(list)}${list.map(item).join('')}${plate}</div>`
  const instance = () => `
<div class="page" data-page="instance">
  ${head('lantern', 'Lantern Valley', `Fabric ${runs}`, '9 hours', 'Last played 2 hours ago')}
  ${pills(true)}
  <div class="leaf now" data-leaf="content">
  ${kindLine('Mods', counts, `<span class="update-all">${icon('download')}Update all<span class="waiting">(${updates.length})</span></span>`)}
  ${searchLine(`Search ${content.length} mods...`)}
  ${toolLine(['newer'])}
  <div class="notice done" hidden>${plate}<i></i><p><b></b><span></span></p><span class="view" data-tip="history">What changed</span><span class="view undo">Undo</span><span class="quiet hide">${icon('x', 16)}</span></div>
  <div class="notice broken" hidden>${plate}<i></i><p><b>Moth Lamps</b> needs <b>Odd Compass</b>, which is turned off.</p><span class="view turn-on">Turn it on</span><span class="quiet ignore">Ignore</span></div>
  ${itemList(content)}
  </div>
</div>`

  const homeSide = (page) => `
<div class="page" data-page="${page}"><div class="roll">
  <section><h3>Playing as</h3><div class="account" data-do="account">${plate}${image('me.png')}<div><b>fernhollow</b><span>Minecraft account</span></div>${icon('down')}</div></section>
  <section><hr><h3>Friends<span class="add">${icon('adduser', 16)}Add</span></h3>
    ${field('Search friends...')}
    <h4>${icon('down', 16)}Online <span>&ndash; 3</span></h4>
    ${friends.map((name, n) => `<div class="friend"><span>${image(`f${n}.png`)}<i></i></span><div><b>${name}</b>Online</div></div>`).join('')}
    <h4>${icon('right', 16)}Offline <span>&ndash; 3</span></h4>
  </section>
  <section class="off-able news" data-of="news"><hr><h3>News</h3>
    ${news.map(([id, title, text, date]) => `<article>${image(`${id}.webp`)}<div><b>${title}</b><p>${text}</p><span>${date}</span></div></article>`).join('')}
    <span class="go">View all news${icon('external')}</span>
  </section>
</div></div>`

  const discoverSide = () => `
<div class="page" data-page="discover"><div class="roll filters">
  <h3>Game version</h3>
  ${field('Search...', 'plate')}
  <div class="versions">${['26.4.1', '26.4', '26.3', '26.2', '26.1.2', '26.1.1', '26.1'].map((v) => `<span>${plate}<b>${v}</b></span>`).join('')}<span><b>More</b></span></div>
  <h3>Loader</h3>
  <div class="chips">${['fabric', 'forge', 'neoforge'].map((l) => chip(loaders[l], l)).join('')}<em>10 more</em></div>
  <h3>Environment</h3>
  <div class="chips">${chip('Client', 'monitor', false)}${chip('Server', 'drive', false)}</div>
  <hr>
  <h3>Category</h3>
  <div class="chips bare">${[['Adventure', 'compass'], ['Cursed', 'bug'], ['Decoration', 'house'], ['Economy', 'dollar'], ['Equipment', 'swords'], ['Food', 'carrot'], ['Game Mechanics', 'sliders'], ['Library', 'library']].map(([name, sign]) => chip(name, sign)).join('')}<em>11 more</em></div>
  <h3>Depends on</h3>
  ${field('Search for a project...', 'plate')}
  <hr>
  <h3>Advanced${icon('wide')}</h3>
</div></div>`

  const link = (sign, text, end = 'external') => `<div class="link">${icon(sign, 16)}${text}${icon(end, 16)}</div>`
  const card = (inside, of = '') => `<section ${of && `class="off-able" data-of="${of}"`}>${inside}<hr></section>`
  const projectSide = () => `
<div class="page" data-page="project"><div class="roll cards">
  ${card(`<h2>Compatibility</h2><p>Minecraft: Java Edition</p><div class="tags">${['26.4.x', '26.3', '26.2', '26.1.x', '1.21.x', '1.20.x', '1.19.x', '1.18.1&ndash;1.18.2', '1.17.1', '1.16.5'].map(tag).join('')}</div><p>Platforms</p><div class="tags">${tag('fabric')}</div><p>Supported environments</p><div class="tags">${tag('own')}</div>`)}
  ${card(`<h2>Dependencies</h2>${needs.slice(0, 5).map((n) => `<div class="need">${mark(n)}<div><b>${n.name}</b><span>${deep(n)}</span></div></div>`).join('')}<div class="pair"><span class="show-graph">${icon('network', 16)}Show graph</span><span class="show-graph">Show all ${needs.length}</span></div>`, 'dependencies')}
  ${card(`<h2>Links</h2>${link('warn', 'Report issues')}${link('code', 'View source')}${link('book', 'Visit wiki')}${link('chat', 'Join Discord server')}<hr class="split">${link('dollar', 'Donate')}`)}
  ${card(`<h2>Tags</h2><div class="tags">${['Lightweight', 'Multiplayer', 'Optimization'].map(tag).join('')}</div>`)}
  ${card(`<h2>Creators</h2><div class="need">${image('f-pack.webp')}<div><b class="group">Fabulously Optimized</b><span class="team">${icon('building', 14)}Organization</span></div></div><hr class="split">${[['robotkoer', 'Owner'], ['alexjs', 'Community Moderator'], ['Kichura', 'Community Moderator'], ['nick9509', 'Community Moderator']].map(([name, role]) => `<div class="need"><span class="face">${icon('box', 24)}</span><div><b>${name}</b><span>${role}</span></div></div>`).join('')}`)}
  ${card(`<h2>Details</h2><div class="fact">${icon('license', 16)}<p>Licensed <a>BSD-3-Clause</a></p></div><div class="fact">${icon('calendar', 16)}Published 4 years ago</div><div class="fact">${icon('commit', 16)}Updated 5 days ago</div><div class="fact off-able" data-of="project-cards">${icon('dollar', 16)}Monetized</div>`)}
  ${card(`<h2>Tools</h2>${link('terminal', 'Copy Ferium command', 'copy')}${link('code', 'Create embed with Modfolio')}`, 'project-cards')}
  <div class="edit off-able" data-of="sidebar-layout">Edit cards</div>
</div></div>`

  const over = () => `
<div class="over graph"><div class="shade"></div><div class="sheet"><div class="cap">Dependency graph<span class="key close">${icon('x')}</span></div><div class="map">${graph()}</div><div class="list"><b>${tree.length - 1} dependencies</b><div class="rows">${tree.map((n) => `<div class="need" data-key="${n.key}"><div class="choice">${mark(n)}<div>${n.name}<span>${deep(n)}</span></div></div>${n.depth ? `<span class="key">${icon('arrow')}</span>` : ''}</div>`).join('')}</div></div></div></div>
<div class="over search"><div class="shade"></div><div class="sheet"><div class="input">${icon('search')}<span class="typed"></span><i></i><span class="hint">Search projects, creators, instances and settings...</span><span class="clear">${icon('x', 16)}</span></div><div class="types"><b>All</b><span>Modpacks</span><span>Mods</span><span>Resource Packs</span><span>Data Packs</span><span>Shaders</span><span>Servers</span></div>
  <div class="answers"><div><p>Type a name, or a loader, game version, category or project type to filter. You can also paste a Modrinth link.</p></div><div><div class="answer">${image('i-build.webp')}<div><b>Create with Friends</b><span>Your instance, Fabric 26.4.1</span></div></div>${found.map(([p, name, downloads]) => `<div class="answer">${image(`${p}.webp`)}<div><b>${name}</b><span>Mod</span></div>${icon('download')}<span>${downloads}</span></div>`).join('')}<div class="answer all">${icon('search')}<b>Search for “create” in Mods</b></div></div></div></div></div>
<div class="over updates"><div class="shade"></div><div class="sheet"><div class="cap">Update projects<span class="key close">${icon('x')}</span></div>
  <div class="changes"><div class="change labels">${tick(true)}<b>Project</b><b>Current version / New version</b><b>Changelog</b></div>
    ${updates.map((c) => `<div class="change">${tick(true)}<div class="who-mod">${glyph(c, 18)}<b>${c.name}</b>${c.on ? '' : `<span class="turns" data-name="${c.name}"></span>`}</div><span>${c.version}</span>${icon('arrow')}<em>R</em><b class="to-build">${c.next}</b>${c.only ? `<span class="fits">Supports ${runs}</span>` : ''}<span class="view">${icon('panel', 16)}View</span></div>`).join('')}</div>
  <div class="turn-all"><i class="flick"></i><span></span></div>
  <div class="foot-line">${icon('alert', 24)}<p>We can’t guarantee updates are safe for your worlds. Review the changelogs and consider a backup.</p><span class="ghost cancel">${icon('x')}Cancel</span><span class="go do-update">${icon('download')}Update ${updates.length} projects</span></div></div></div>
<div class="over win"><div class="shade"></div><div class="sheet"></div></div>
<div class="wins"><span>${icon('minus')}</span><span>${icon('square')}</span><span>${icon('x')}</span></div>`

  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const order = ['home', 'discover', 'project', 'instance', 'add', 'sky', 'winter']
  const late = ['add', 'sky', 'winter']
  const sideOf = (page) => (['sky', 'winter'].includes(page) ? 'instance' : page)
  const place = { 'pack-content': 'project', 'mod-settings': 'instance', 'world-backups': 'instance', 'pack-ready': 'sky', 'keep-settings': 'winter', 'find-by-mod': 'home', 'better-export': 'instance', 'crash-reason': 'instance', 'make-faster': 'instance', 'java-help': 'winter', 'pack-order': 'instance', 'game-ready': 'instance', 'downloads-filter': 'discover', 'several-at-once': 'add', 'needed-mods': 'instance', 'world-tools': 'instance', 'instance-bin': 'home', 'second-copy': 'sky', 'instance-account': 'instance', 'offline-accounts': 'home', news: 'home', 'gallery-background': 'project', dependencies: 'project', 'project-cards': 'project', activity: 'project', 'sidebar-layout': 'project', 'quick-actions': 'discover', 'version-check': 'instance', 'mod-problems': 'instance' }
  const extras = new Set(['app-size', 'pack-content', 'mod-settings', 'world-backups', 'pack-ready', 'keep-settings', 'find-by-mod', 'better-export', 'crash-reason', 'make-faster', 'java-help', 'pack-order', 'game-ready', 'downloads-filter', 'several-at-once', 'needed-mods', 'world-tools', 'instance-bin', 'second-copy', 'instance-account', 'offline-accounts'])
  const firstLeaf = { instance: 'content', project: 'story' }
  const leafFor = { 'pack-content': 'inside', 'world-backups': 'worlds', 'world-tools': 'worlds', 'pack-order': 'packs' }
  const word = 'create'
  const CUT = 260
  const FAR = 400
  const ARRIVES = 440

  const swing = (d, v, t, z, w) => {
    if (z === 1) {
      const e = Math.exp(-w * t)
      const c = v + w * d
      return [(d + c * t) * e, (v - w * c * t) * e]
    }
    const r = w * Math.sqrt(1 - z * z)
    const e = Math.exp(-z * w * t)
    const c = (v + z * w * d) / r
    const cos = Math.cos(r * t)
    const sin = Math.sin(r * t)
    return [e * (d * cos + c * sin), e * ((c * r - z * w * d) * cos - (d * r + z * w * c) * sin)]
  }
  const LONG = 0.6
  const spring = (z, w) => {
    const points = Array.from({ length: 31 }, (_, n) => (n === 30 ? 1 : +(1 - swing(1, 0, (n / 30) * LONG, z, w)[0]).toFixed(4)))
    const easing = `linear(${points.join()})`
    return { z, w, easing: CSS.supports('animation-timing-function', easing) ? easing : 'cubic-bezier(.22,.9,.3,1)' }
  }
  const calm = spring(1, 13.5)
  const lively = spring(0.74, 15)

  const inPage = '.roll, .roll > *, .roll section > .fact, .roll section > hr'
  const inMain = '.p, hr, .mod > :not(.p), .tools > :not(.field), .ends > *, .row > .go, .row > .dots, .head > .go, .head > .dots, .chart, .banner img, .item > :not(.p), .notice > :not(.p)'
  const growth = (e) => (e.matches('.fade, .edge') ? 'both' : e.matches('.p, hr') ? 'wide' : e.matches('.mod > img, .mod > .glyph, .banner img') ? 'whole' : null)

  const motion = (box) => {
    const parts = new Map()
    const add = (e, page) => parts.set(e, { page, grows: e.closest('.roll') ? null : growth(e), spring: e.matches('.to') ? lively : calm, folds: !!e.dataset.of && !!e.closest('.roll'), up: null })
    const pages = []
    const take = (page) => {
      pages.push(page)
      add(page, page)
      page.querySelectorAll(page.closest('.main') ? inMain : inPage).forEach((e) => add(e, page))
    }
    const climb = () => {
      for (const [e, part] of parts) for (let up = e.parentElement; !part.up && up && up !== box; up = up.parentElement) if (parts.has(up)) part.up = up
    }
    box.querySelectorAll('.to, .rule, .side, .fade.ad, .ring > *').forEach((e) => add(e, null))
    box.querySelectorAll('.page').forEach(take)
    climb()
    const frameOf = box.querySelector('.ring')
    const runs = new Map()
    let rests = new Map()
    let timer = 0

    const measure = (e, part, from) => {
      const r = e.getBoundingClientRect()
      return [(r.left - from.left) / from.scale, (r.top - from.top) / from.scale, r.width / from.scale, r.height / from.scale, part.folds && e.classList.contains('off') ? 1 : 0]
    }
    const origin = () => {
      const r = box.getBoundingClientRect()
      return { left: r.left, top: r.top, scale: r.width / box.offsetWidth }
    }
    const sample = (e) => {
      const run = runs.get(e)
      if (!run) return null
      const t = Math.min((run.motion.currentTime ?? 0) / 1000, LONG)
      return run.from.map(([d, v]) => (t >= LONG ? [0, 0] : swing(d, v, t, run.spring.z, run.spring.w)))
    }
    const frame = (part, o, fold) => {
      const f = { translate: `${o[0].toFixed(2)}px ${o[1].toFixed(2)}px` }
      if (part.grows) f.scale = `${1 + o[2]} ${1 + (part.grows === 'both' ? o[3] : part.grows === 'whole' ? o[2] : 0)}`
      if (part.folds) f.clipPath = `inset(0 -20px ${(Math.max(0, Math.min(1, fold + o[4])) * 100).toFixed(2)}% -20px)`
      return f
    }
    const play = (e, part, from, fold) => {
      const flat = from.every(([, v]) => Math.abs(v) < 0.01)
      const frames = flat
        ? [frame(part, from.map(([d]) => d), fold), frame(part, [0, 0, 0, 0, 0], fold)]
        : Array.from({ length: 25 }, (_, n) => frame(part, from.map(([d, v]) => (n === 24 ? 0 : swing(d, v, (n / 24) * LONG, part.spring.z, part.spring.w)[0])), fold))
      const run = { from, spring: part.spring, motion: e.animate(frames, { duration: LONG * 1000, easing: flat ? part.spring.easing : 'linear' }) }
      run.motion.onfinish = () => runs.get(e) === run && runs.delete(e)
      runs.set(e, run)
    }
    const settled = () => {
      box.querySelectorAll('.moving').forEach((e) => e.classList.remove('moving'))
    }

    return {
      forget: () => (rests = new Map()),
      adopt(page, more) {
        if (more) page.querySelectorAll(more).forEach((e) => parts.has(e) || add(e, page))
        else take(page)
        climb()
        rests = new Map()
      },
      follow(copy) {
        if (!runs.size) return
        const own = [...box.querySelectorAll('*')].filter((e) => !e.closest('.page:not([data-at="now"], .moving), .over, .ring, canvas'))
        const twins = copy.querySelectorAll('*')
        own.forEach((e, n) => {
          const run = runs.get(e)
          if (run) twins[n].animate(run.motion.effect.getKeyframes(), run.motion.effect.getTiming()).currentTime = run.motion.currentTime
        })
      },
      flip(change, { next, only } = {}) {
        if (still.matches) {
          rests = new Map()
          change()
          return settled()
        }
        const coming = next ? pages.filter((p) => p.dataset.page === (p.closest('.main') ? next : sideOf(next))) : []
        const going = pages.filter((p) => p.dataset.at === 'now' || p.classList.contains('moving'))
        const seen = new Set([null, ...going, ...coming])
        const list = [...parts].filter(([e, part]) => (e.isConnected || parts.delete(e) && false) && (only ? only(e) : seen.has(part.page)) && !(e.parentElement.matches('.ring:not(.on)')))
        const now = new Map(list.map(([e]) => [e, sample(e)]))
        for (const [e] of list) {
          runs.get(e)?.motion.cancel()
          runs.delete(e)
        }
        for (const p of [...going, ...coming]) p.classList.add('moving')
        const missing = list.filter(([e]) => !rests.has(e) || e.parentElement === frameOf)
        if (missing.length) {
          const from = origin()
          for (const [e, part] of missing) rests.set(e, measure(e, part, from))
        }
        const old = rests
        change()
        const from = origin()
        const fresh = new Map(list.map(([e, part]) => [e, measure(e, part, from)]))
        rests = only ? new Map([...old, ...fresh]) : fresh
        const zero = [0, 0]
        const jobs = []
        for (const [e, part] of list) {
          const a = old.get(e)
          const b = fresh.get(e)
          if (!a[2] || !b[2]) continue
          const c = now.get(e) ?? [zero, zero, zero, zero, zero]
          const pa = part.up && old.get(part.up)
          const pb = part.up && fresh.get(part.up)
          const dx = a[0] - b[0] - (pa && pb ? pa[0] - pb[0] : 0)
          const dy = a[1] - b[1] - (pa && pb ? pa[1] - pb[1] : 0)
          const size = (n) => (!part.grows || !b[n + 2] ? zero : [(a[n + 2] * (1 + c[n + 2][0])) / b[n + 2] - 1, (c[n + 2][1] * a[n + 2]) / b[n + 2]])
          const start = [[c[0][0] + dx, c[0][1]], [c[1][0] + dy, c[1][1]], size(0), size(1), [c[4][0] + a[4] - b[4], c[4][1]]]
          if (Math.abs(start[0][0]) + Math.abs(start[1][0]) < 0.08 && Math.abs(start[2][0]) + Math.abs(start[3][0]) + Math.abs(start[4][0]) < 0.002 && start.every(([, v]) => Math.abs(v) < 0.5)) continue
          jobs.push([e, part, start, b[4]])
        }
        for (const [e, part, start, fold] of jobs) {
          if (part.folds) e.classList.add('moving')
          play(e, part, start, fold)
        }
        clearTimeout(timer)
        timer = setTimeout(settled, LONG * 1000 + 60)
      },
    }
  }

  const shatter = (host, ad) => {
    const canvas = document.createElement('canvas')
    canvas.className = 'shards'
    host.append(canvas)
    const columns = 34
    const rows = 28
    const reach = [430, 420, 90, 70]
    let gl = null
    let at = {}
    let p = 0
    let speed = 0
    let goal = 0
    let last = 0
    let frame = 0
    let done = null
    let fitted = false
    let begun = null
    const begin = () => {
      if (begun || gl !== null || !ad.complete || !ad.naturalWidth) return
      const g = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' })
      if (!g) return
      const program = g.createProgram()
      for (const [type, source] of [[g.VERTEX_SHADER, `attribute vec2 a;attribute vec4 r;uniform float p,s;uniform vec2 full,home;varying vec2 cell;varying float q,kind;
void main(){float wait=clamp((a.x*.25+(${rows}.-a.y)*.75+r.x*9.-4.)/36.,0.,1.);q=clamp(p*1.35-wait*.35,0.,1.);float m=q*q*(1.7-.7*q);
vec2 way=vec2((a.x-28.)/16.+(r.y-.65)*1.15,-.55-r.z*.9+a.y*.012);
vec2 at=home+(a+.5)*10.*s+s*(way*m*(230.+190.*r.w)+vec2(sin(q*5.+r.x*6.3)*16.*q,cos(q*4.+r.y*6.3)*9.*q));
gl_Position=vec4(at/full*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);gl_PointSize=10.*s*(1.+.35*smoothstep(.04,.3,q));cell=a;kind=r.x;}`], [g.FRAGMENT_SHADER, `precision mediump float;uniform sampler2D ad,signs;uniform vec2 edge;varying vec2 cell;varying float q,kind;
void main(){vec2 c=gl_PointCoord,g=vec2(${columns}.,${rows}.);vec4 whole=texture2D(ad,(cell+c)/g);vec3 flat3=texture2D(ad,(cell+.5)/g).rgb;
float light=dot(flat3,vec3(.3,.59,.11));float n=floor(clamp(light*5.+kind*4.,0.,8.));float sign=texture2D(signs,vec2((n+c.x)/9.,c.y)).a;
float t=smoothstep(.0,.2,q);float seen=mix(1.,sign,t)*(1.-smoothstep(.66,1.,q))*(1.-smoothstep(edge.x,edge.y,gl_FragCoord.x));vec3 color=mix(whole.rgb,flat3*1.1+.06,t);gl_FragColor=vec4(color*seen,seen);}`]]) {
        const shader = g.createShader(type)
        g.shaderSource(shader, source)
        g.compileShader(shader)
        g.attachShader(program, shader)
      }
      g.linkProgram(program)
      begun = { g, program, later: g.getExtension('KHR_parallel_shader_compile') }
    }
    const ready = () => {
      if (gl !== null) return gl
      begin()
      gl = false
      if (!begun) return gl
      const { g, program } = begun
      if (!g.getProgramParameter(program, g.LINK_STATUS)) return gl
      g.useProgram(program)
      const signs = document.createElement('canvas')
      signs.width = 32 * 9
      signs.height = 32
      const pen = signs.getContext('2d')
      pen.font = '700 34px ui-monospace, Consolas, monospace'
      pen.textAlign = 'center'
      pen.textBaseline = 'middle'
      ;[...':+=xo%#&@'].forEach((sign, n) => pen.fillText(sign, n * 32 + 16, 17))
      try {
        ;[ad, signs].forEach((source, unit) => {
          g.activeTexture(g.TEXTURE0 + unit)
          g.bindTexture(g.TEXTURE_2D, g.createTexture())
          for (const [key, value] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, key, value)
          g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source)
        })
      } catch {
        return gl
      }
      const cells = new Float32Array(columns * rows * 6)
      for (let n = 0; n < columns * rows; n++) cells.set([n % columns, Math.floor(n / columns), Math.random(), Math.random(), Math.random(), Math.random()], n * 6)
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer())
      g.bufferData(g.ARRAY_BUFFER, cells, g.STATIC_DRAW)
      for (const [name, size, start] of [['a', 2, 0], ['r', 4, 8]]) {
        const spot = g.getAttribLocation(program, name)
        g.enableVertexAttribArray(spot)
        g.vertexAttribPointer(spot, size, g.FLOAT, false, 24, start)
      }
      g.enable(g.BLEND)
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
      for (const name of ['p', 's', 'full', 'home', 'edge', 'ad', 'signs']) at[name] = g.getUniformLocation(program, name)
      g.uniform1i(at.ad, 0)
      g.uniform1i(at.signs, 1)
      canvas.addEventListener('webglcontextlost', () => (gl = false))
      return (gl = g)
    }
    const fit = () => {
      fitted = true
      const outer = host.getBoundingClientRect()
      const slot = ad.getBoundingClientRect()
      const scale = slot.width / 336
      const dense = Math.min(devicePixelRatio || 1, 2)
      const [left, top, right, bottom] = reach.map((n) => n * scale)
      const width = left + slot.width + right
      const height = top + slot.height + bottom
      Object.assign(canvas.style, { left: `${slot.left - outer.left - left}px`, top: `${slot.top - outer.top - top}px`, width: `${width}px`, height: `${height}px` })
      if (canvas.width !== Math.round(width * dense) || canvas.height !== Math.round(height * dense)) {
        canvas.width = Math.round(width * dense)
        canvas.height = Math.round(height * dense)
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(at.full, canvas.width, canvas.height)
      gl.uniform2f(at.home, left * dense, top * dense)
      gl.uniform1f(at.s, scale * dense)
      const edge = (outer.right - slot.left + left) * dense
      gl.uniform2f(at.edge, edge, edge + 20 * dense)
    }
    const paint = () => {
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform1f(at.p, p)
      gl.drawArrays(gl.POINTS, 0, columns * rows)
    }
    const step = (now) => {
      const seconds = Math.min(now - last, 50) / 1000
      last = now
      speed += ((goal ? 1 : -1.35) - speed) * (1 - Math.exp(-seconds / 0.06))
      p = Math.max(0, Math.min(1, p + speed * seconds))
      if (gl && p !== goal) {
        paint()
        frame = requestAnimationFrame(step)
        return
      }
      frame = 0
      p = goal
      speed = 0
      done?.()
      canvas.style.visibility = 'hidden'
    }
    return {
      warm() {
        begin()
        const go = () => {
          if (!begun || fitted) return
          if (begun.later && !begun.g.getProgramParameter(begun.program, begun.later.COMPLETION_STATUS_KHR)) return setTimeout(go, 60)
          if (ready()) setTimeout(() => {
            if (fitted) return
            fit()
            paint()
          }, 40)
        }
        setTimeout(go, 60)
      },
      run(away, end) {
        if (!ready()) return false
        goal = away ? 1 : 0
        done = end
        if (frame) return true
        p = 1 - goal
        speed = goal ? 1 : -1.35
        if (!fitted) fit()
        paint()
        canvas.style.visibility = 'visible'
        last = performance.now()
        frame = requestAnimationFrame(step)
        return true
      },
      get busy() {
        return !!frame
      },
      end() {
        cancelAnimationFrame(frame)
        frame = 0
        speed = 0
        fitted = false
        canvas.style.visibility = 'hidden'
      },
    }
  }

  const snowfall = (box) => {
    const canvas = document.createElement('canvas')
    canvas.className = 'snow'
    canvas.width = canvas.height = 1
    box.append(canvas)
    let context = null
    const flakes = Array.from({ length: 73 }, () => ({ x: Math.random() * 1280, y: Math.random() * 800, depth: Math.random() ** 1.4, phase: Math.random() * 7, sway: 0.6 + Math.random() * 1.2 }))
    let seen = false
    let on = false
    let last = 0
    let clock = 0
    let frame = 0
    const paint = () => {
      const light = box.dataset.base === 'light'
      context.clearRect(0, 0, 1280, 800)
      context.fillStyle = getComputedStyle(box).getPropertyValue(light ? '--blue' : '--t1')
      context.globalAlpha = light ? 0.4 : 0.45
      context.beginPath()
      for (const { x, y, depth } of flakes) {
        const size = 0.8 + depth * 1.7
        context.moveTo(x + size, y)
        context.arc(x, y, size, 0, Math.PI * 2)
      }
      context.fill()
    }
    const step = (now) => {
      frame = requestAnimationFrame(step)
      if (now - last < 32) return
      const seconds = Math.min(now - last, 100) / 1000
      last = now
      clock += seconds
      const wind = Math.sin(clock * 0.11) * 9
      for (const f of flakes) {
        f.y += (20 + f.depth * 45) * seconds
        f.x += (wind * (0.4 + f.depth) + Math.sin(clock * f.sway + f.phase) * 12 * (0.5 + f.depth)) * seconds
        f.x = f.x < -5 ? 1285 : f.x > 1285 ? -5 : f.x
        if (f.y > 805) Object.assign(f, { y: -5, x: Math.random() * 1280 })
      }
      paint()
    }
    const update = () => {
      cancelAnimationFrame(frame)
      if (still.matches) context?.clearRect(0, 0, 1280, 800)
      else if (on && seen) frame = requestAnimationFrame(step)
    }
    new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      update()
    }).observe(canvas)
    still.addEventListener('change', update)
    return (next) => {
      on = next
      if (on && !context) {
        const dense = box.closest('[data-crop]') ? 1 : 2
        canvas.width = 1280 * dense
        canvas.height = 800 * dense
        context = canvas.getContext('2d')
        context.scale(dense, dense)
      }
      update()
    }
  }

  const script = new URL('more.js', document.currentScript.src).href
  const fetchMore = () => (createApp.loading ??= Promise.all([['link', { rel: 'stylesheet', href: script.replace(/js$/, 'css') }], ['script', { src: script }]].map(([tag, values]) => new Promise((done, failed) => {
    const part = Object.assign(document.createElement(tag), values, { onload: done, onerror: failed })
    document.head.append(part)
  }))))

  window.createApp = (element, { marker = false, page = 'home' } = {}) => {
    const app = document.createElement('div')
    app.className = 'mapp'
    app.setAttribute('aria-hidden', 'true')
    app.innerHTML = `<div class="window">${bars()}<div class="body"><div class="main">${home()}${discover()}${project()}${instance()}</div><div class="side"><div class="scroll">${homeSide('home')}${discoverSide()}${projectSide()}${homeSide('instance')}</div><i class="fade upper"></i><i class="fade end"></i><i class="fade ad"></i></div><span class="offer">${icon('upgrade', 24)}Upgrade to Modrinth+</span><div class="slot">${image('ad.webp')}</div></div>${over()}<div class="ring">${['tl', 'tr', 'bl', 'br'].map((n) => `<i class="${n}"></i>`).join('')}${['n', 'e', 's', 'w'].map((n) => `<i class="edge ${n}"></i>`).join('')}</div></div>`
    element.append(app)
    const box = app.firstElementChild
    const find = (selector) => box.querySelector(selector)
    const all = (selector) => [...box.querySelectorAll(selector)]
    const snow = snowfall(find('.body'))
    const frame = find('.ring')
    const slot = find('.slot')
    const ad = slot.firstElementChild
    const { flip, forget, follow: trail, adopt } = motion(box)
    const shards = shatter(app, ad)

    const wanted = new Set()
    let theme = 'app'
    let open = null
    let changed = new Set()
    let shown = new Set()
    let timers = []
    let fading = 0
    let camera = null
    let back = 0
    let updated = false
    let last = null
    let ignored = false
    let several = false
    let waiting = null
    let sliding = 0
    let more
    const leaves = { ...firstLeaf }
    const awake = new Set()
    const asleep = new Set()
    const patched = new Set()

    const state = () => ({ page, theme, features: [...wanted], graph: open === 'graph', search: open === 'search', problem: page === 'instance' && problem(), updates: open === 'updates' ? 'open' : page !== 'instance' ? null : !updated ? 'ready' : last && wanted.has('update-history') ? 'done' : null, next: more?.next()?.[0] ?? null, own: !!more?.scene() })
    const problem = () => leaves.instance === 'content' && wanted.has('mod-problems') && !ignored && !awake.has('Odd Compass') && !asleep.has('Moth Lamps')
    const tell = () => element.dispatchEvent(new CustomEvent('change', { detail: state() }))
    const later = (work, wait) => timers.push(setTimeout(work, still.matches ? 0 : wait))
    const calmDown = () => {
      timers.forEach(clearTimeout)
      timers = []
      waiting = null
    }
    const flipped = (name, work) => {
      const on = wanted.has(name)
      if (on) wanted.delete(name)
      else wanted.add(name)
      const result = work()
      if (on) wanted.add(name)
      else wanted.delete(name)
      return result
    }

    const placeOf = (e) => {
      let [left, top] = [0, 0]
      for (let at = e; at && at !== box; at = at.offsetParent) {
        left += at.offsetLeft + (at === e ? 0 : at.clientLeft)
        top += at.offsetTop + (at === e ? 0 : at.clientTop)
      }
      return [left, top, e.offsetWidth, e.offsetHeight]
    }
    const edgeOf = () => box.offsetWidth - (shown.has('ads') ? 300 : 336)
    const boxOf = (name) => {
      const edge = edgeOf()
      const right = box.offsetWidth - 1 - edge
      const low = box.offsetHeight
      if (extras.has(name)) return more?.boxOf(name) ?? null
      if (name === 'ads') return [edge + 8, low - 272, right - 14, 264]
      if (name === 'plus-upsell') return shown.has('ads') ? null : [edge + 60, low - 320, 220, 36]
      if (name === 'hosting-promo') return [8, 152, 48, 48]
      if (place[name] !== page) return null
      if (name === 'gallery-background') return [66, 50, edge - 68, 240]
      if (name === 'version-check') {
        const [left, top] = placeOf(find('.items'))
        return leaves.instance === 'content' ? [left + 6, top + 6, 330, low - 14 - top] : null
      }
      if (name === 'mod-problems') return find('.broken').hidden ? null : placeOf(find('.broken'))
      if (name === 'activity') return [edge - 208, 154, 184, 54]
      const part = find(`.roll [data-of="${name}"]`)
      if (!part) return null
      const [, start, , height] = placeOf(part)
      const top = start + 6
      const end = Math.min(low - (shown.has('ads') ? 6 : 284), camera ? camera[1] + camera[2] * 0.625 - 8 : low)
      return [edge + 7, top, right - 13, Math.max(40, Math.min(height - 12, end - top))]
    }
    const put = (at) => Object.assign(frame.style, { left: `${at[0]}px`, top: `${at[1]}px`, width: `${at[2]}px`, height: `${at[3]}px` })
    const point = (name) => {
      clearTimeout(fading)
      const left = sliding - performance.now()
      if (name && left > 0) {
        fading = setTimeout(point, left, name)
        return
      }
      const at = name ? boxOf(name) : null
      if (!at) return frame.classList.remove('on')
      flip(() => put(at), { only: (e) => e.parentElement === frame })
      frame.classList.add('on')
    }

    let old = []
    const leave = (parts) => {
      old.forEach((e) => e.remove())
      old = parts.map((e) => {
        const copy = e.cloneNode(true)
        copy.classList.add('old', shown.has('ads') ? 'narrow' : 'wide')
        if (!e.matches('.page')) Object.assign(copy.style, { left: `${e.offsetLeft}px`, top: `${e.offsetTop}px`, width: `${e.offsetWidth}px` })
        e.parentElement.append(copy)
        copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => copy.remove()
        return copy
      })
    }
    const draw = (scroll = 0) => {
      drop()
      const adGoes = wanted.has('ads') !== shown.has('ads')
      const marks = wanted.has('quick-actions') !== shown.has('quick-actions')
      const notices = [['.done', !!last && wanted.has('update-history')], ['.broken', problem()]].filter(([name, stays]) => !stays && !find(name).hidden).map(([name]) => find(name))
      if ((adGoes || marks || (notices.length && page === 'instance')) && !still.matches) leave([
        ...notices,
        ...(adGoes ? [find('.side .page[data-at="now"]')] : []),
        ...(adGoes && page === 'project' ? [find('.story'), find('.about p')] : []),
        ...(marks && page === 'discover' ? all('.what p:not(.old)') : []),
      ])
      shown = new Set(wanted)
      box.dataset.on = [...shown].join(' ')
      for (const e of all('[data-of]').filter((e) => !e.closest('.old'))) {
        const name = e.dataset.of
        if (!name) continue
        e.classList.toggle('off', shown.has(name) === (name === 'news' || name === 'hosting-promo'))
      }
      const roll = find(`.side .page[data-page="${sideOf(page)}"] .roll`)
      let top = 0
      if (scroll) {
        const target = find(`.side .page[data-page="${sideOf(page)}"] [data-of="${scroll}"]`)
        const room = box.offsetHeight - (shown.has('ads') ? 48 : 328)
        if (target && target.offsetTop + target.offsetHeight > room - 8) top = Math.max(0, Math.min(target.offsetTop - 8, roll.offsetHeight - room + 24))
      }
      roll.style.top = `${-top}px`
      box.classList.toggle('scrolled', top > 0)
      snow(shown.has('snow'))
      find('.done').hidden = !last || !shown.has('update-history')
      find('.done b').textContent = `${updates.length} projects ${last === 'back' ? 'are back' : 'updated'}`
      find('.broken').hidden = !problem()
      more?.draw()
      if (adGoes) return shown.has('ads')
    }
    const adMoves = (away) => {
      if (still.matches) return slot.classList.toggle('gone', away)
      slot.classList.remove('soft')
      const run = shards.run(away, () => slot.classList.toggle('gone', away))
      slot.classList.toggle('soft', !run)
      slot.classList.toggle('gone', run || away)
      element.dispatchEvent(new CustomEvent('burst', { detail: { ad, away, colors: ['#ff5a36', '#ff9a62', '#ffffff', '#17181c', '#4a43d6'] } }))
    }
    const change = (work, next) => {
      let away
      flip(() => {
        away = work()
      }, { next })
      if (away !== undefined) adMoves(away)
    }

    const answers = all('.answer')
    const choose = (row) => answers.forEach((e) => e.classList.toggle('at', e === row))
    for (const row of answers) row.addEventListener('pointermove', ({ pointerType }) => pointerType === 'mouse' && choose(row))
    const items = all('.item:not(.labels)')
    const turns = all('.turns')
    const everyone = find('.turn-all')
    const chosen = new Set()
    let always = false
    const pickAll = (on) => {
      for (const tag of turns) {
        if (on) chosen.add(tag.dataset.name)
        else chosen.delete(tag.dataset.name)
      }
      mark()
    }
    const mark = () => {
      for (const tag of turns) {
        const on = chosen.has(tag.dataset.name)
        tag.textContent = on ? 'Turns on' : 'Disabled'
        tag.classList.toggle('on', on)
        tag.hidden = awake.has(tag.dataset.name)
      }
      const asleep = turns.filter((tag) => !tag.hidden)
      everyone.hidden = !asleep.length
      everyone.lastChild.textContent = `Turn on the ${asleep.length} disabled project${asleep.length > 1 ? 's' : ''} after the update`
      everyone.classList.toggle('on', asleep.every((tag) => chosen.has(tag.dataset.name)))
    }
    const fill = (next) => {
      updated = next
      box.classList.toggle('updated', updated)
      content.forEach((c, n) => {
        const fresh = (updated || patched.has(c.name)) && !!c.next
        const [version, , file] = items[n].querySelector('.build').children
        version.textContent = fresh ? c.next : c.version
        file.textContent = c.build.replace('*', version.textContent)
        items[n].classList.toggle('waits', !fresh && !!c.next)
        items[n].classList.toggle('fresh', fresh)
        items[n].classList.toggle('dim', asleep.has(c.name) || (!c.on && !awake.has(c.name)))
      })
      find('.waiting').textContent = `(${updates.filter((c) => !patched.has(c.name)).length})`
    }
    const setPictures = (next) => {
      if (next === !!box.dataset.pictures) return
      if (next) box.dataset.pictures = 'on'
      else delete box.dataset.pictures
      drop()
      forget()
    }
    const reset = () => {
      awake.clear()
      asleep.clear()
      patched.clear()
      last = null
      ignored = false
      fill(false)
      mark()
    }
    const renew = (name) => {
      if (!wanted.has(name)) return
      if (name === 'version-check' && updated) reset()
      if (name !== 'mod-problems') return
      awake.delete('Odd Compass')
      ignored = false
      fill(updated)
      mark()
    }
    const setBack = (next) => {
      last = next
      find('.done p span').textContent = `, today at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      fill(next === 'updated')
    }
    const setOpen = (next) => {
      if (open === next) return
      drop()
      if (next === 'updates') pickAll(always)
      if (open === 'win') more.closed()
      if (next === 'win') frame.classList.remove('on')
      open = next
      box.dataset.open = next ?? ''
      if (next !== 'search') return
      delete box.dataset.typed
      choose(answers[0])
      const typed = find('.typed')
      typed.textContent = ''
      for (let n = 1; n <= word.length; n++) later(() => {
        box.dataset.typed = n < word.length ? 'part' : 'all'
        typed.textContent = word.slice(0, n)
      }, 380 + n * 80)
      later(() => (box.dataset.typed = 'found'), 380 + word.length * 80 + 220)
    }

    const arrange = () => {
      const side = sideOf(page)
      box.dataset.page = page
      box.dataset.side = side
      for (const p of all('.page')) {
        const at = p.closest('.main') ? page : side
        p.dataset.at = p.dataset.page === at ? 'now' : order.indexOf(p.dataset.page) < order.indexOf(at) ? 'before' : 'after'
      }
      for (const e of all('.crumbs > span')) e.classList.toggle('here', e.dataset.page === page)
      for (const e of all('[data-to]')) e.classList.toggle('at', e.dataset.to === page)
    }
    const setLeaf = (at, name) => {
      if (!firstLeaf[at]) return
      leaves[at] = name
      for (const e of find(`.main .page[data-page="${at}"]`).querySelectorAll('[data-leaf]')) e.classList.toggle('now', e.dataset.leaf.split(' ').includes(name))
    }
    const turnLeaf = (name) => {
      if (leaves[page] === name) return false
      const swap = () => {
        setOpen(null)
        setLeaf(page, name)
        draw()
      }
      frame.classList.remove('on')
      if (element.dataset.crop) cut(swap)
      else {
        if (!still.matches) fadeFrom(200)
        swap()
        forget()
      }
      return true
    }
    const load = () => (more === undefined ? fetchMore().then(() => {
      more ??= createApp.more(core)
      adopted()
    }, () => (more = null)) : Promise.resolve())
    const adopted = () => {
      forget()
      arrange()
      more.draw()
      frame.classList.remove('on')
      more.warm()
      box.classList.add('warms')
      setTimeout(() => box.classList.remove('warms'), 400)
    }
    const show = (next, spot, scroll, leaf) => {
      if (page === next || !order.includes(next)) return
      if (late.includes(next) && !more) return more === undefined && load().then(() => more && show(next, spot, scroll, leaf))
      calmDown()
      more?.calm()
      frame.classList.remove('on')
      const swap = () => {
        setOpen(null)
        page = next
        setLeaf(next, leaf ?? firstLeaf[next])
        if (page === 'instance' && !leaf) reset()
        arrange()
        return draw(scroll)
      }
      if (element.dataset.crop) cut(() => {
        swap()
        aim(spot ?? null)
      })
      else {
        change(swap, next)
        if (!still.matches) sliding = performance.now() + ARRIVES
      }
      tell()
    }
    const cut = (work) => {
      if (!still.matches) fadeFrom(CUT)
      box.style.transition = 'none'
      work()
      forget()
      box.getBoundingClientRect()
      box.style.transition = ''
    }

    const spots = { ads: [740, 462, 540], 'plus-upsell': [840, 360, 440], 'hosting-promo': [0, 60, 440], dependencies: [680, 54, 600], 'quick-search': [210, 98, 860], 'version-check': [72, 384, 600], 'mod-problems': [72, 300, 600], pictures: [64, 104, 920], updates: [124, 256, 560], graph: [48, 30, 1184] }
    const aim = (to) => {
      clearTimeout(back)
      back = 0
      if (String(to) === String(camera)) return false
      camera = to
      rest()
      const [x, y, w] = to ?? [0, 0, 1280]
      const zoom = 1280 / w
      box.style.scale = to ? zoom : ''
      box.style.translate = to ? `calc(${-x * zoom}px * var(--scale)) calc(${-y * zoom}px * var(--scale))` : ''
      return true
    }
    const spotOf = (name) => {
      const edge = edgeOf()
      const wide = { 'gallery-background': [52, 36, edge - 44], activity: [edge - 424, 60, 440], dependencies: wanted.has('ads') ? [680, 322, 600] : null, news: [760, wanted.has('ads') ? 440 : 54, 520] }
      return wide[name] ?? spots[name] ?? more?.spotOf(name) ?? null
    }
    const turnTo = (spot, swift) => {
      clearTimeout(back)
      back = 0
      if (String(spot) === String(camera)) return false
      if (spot && (swift || (camera && Math.abs(spot[0] - camera[0]) > FAR))) cut(() => aim(spot))
      else aim(spot)
      return true
    }
    const look = (name, stay, swift) => {
      if (!element.dataset.crop) return false
      const moved = turnTo(spotOf(name), swift)
      if (camera && !stay) back = setTimeout(aim, still.matches ? 4200 : 3000, null)
      return moved
    }
    const goalOf = (name) => {
      const target = more || !extras.has(name) ? place[name] : null
      return [target, target && (leafFor[name] ?? firstLeaf[target])]
    }
    const visit = (name) => {
      const spot = name ? flipped(name, () => spotOf(name)) : null
      const [target, leaf] = goalOf(name)
      if (open && open !== 'graph') setOpen(null)
      if (target && target !== page) {
        show(target, spot, 0, leaf)
        return element.dataset.crop ? CUT + 80 : 520
      }
      if (leaf && turnLeaf(leaf)) {
        if (element.dataset.crop) turnTo(spot)
        return 260
      }
      return element.dataset.crop && turnTo(spot) ? 400 : 0
    }
    const letGo = () => {
      if (camera && !back && !open) back = setTimeout(aim, 1500, null)
    }

    const settle = () => {
      if (more === undefined && [...changed].some((name) => extras.has(name))) return load().then(settle)
      const only = !several && changed.size === 1 ? [...changed][0] : null
      const own = more && extras.has(only)
      more?.calm()
      if (waiting && only && waiting !== only) {
        const away = flipped(only, () => draw())
        if (away !== undefined) slot.classList.toggle('gone', away)
      }
      if (only) renew(only)
      else if ([...changed].some((name) => place[name] === 'instance')) reset()
      changed = new Set()
      several = false
      calmDown()
      clearTimeout(fading)
      const searches = only === 'quick-search' && wanted.has(only)
      if (!wanted.has('picture-view')) setPictures(false)
      if (!only) {
        frame.classList.remove('on')
        if (camera) {
          let away
          cut(() => {
            setOpen(null)
            aim(null)
            away = draw()
          })
          if (away !== undefined) slot.classList.toggle('gone', away)
          return tell()
        }
      }
      const [target, leaf] = goalOf(only)
      const travels = target && target !== page
      const turns = target && !travels && leaf && turnLeaf(leaf)
      const removes = only === 'news' && wanted.has(only)
      const apply = () => {
        waiting = null
        const marks = marker && only && wanted.has(only) !== shown.has(only) && only !== 'ads'
        const before = marks ? boxOf(only) : null
        if (!before) frame.classList.remove('on')
        else if (!frame.classList.contains('on')) {
          put(before)
          frame.classList.add('on')
        }
        const act = (scroll) => {
          let away
          let after = null
          flip(() => {
            away = draw(scroll)
            if (marks && !find(`.roll [data-of="${only}"].off`)) after = boxOf(only)
            if (after) put(after)
          })
          if (after) frame.classList.add('on')
          if (away !== undefined) adMoves(away)
          if (before || after) fading = setTimeout(() => frame.classList.remove('on'), !after || find(`[data-of="${only}"].off`) ? 420 : 1050)
        }
        if (removes && !shown.has('ads') && !wanted.has('ads')) {
          if (box.classList.contains('scrolled')) return act()
          flipped(only, () => flip(() => {
            draw(only)
            if (before) put(boxOf(only))
          }))
          return later(act, 420)
        }
        if (own) more.ready(only, wanted.has(only))
        act(only === 'news' && element.dataset.crop && wanted.has('ads') ? 0 : only)
        if (own) {
          more.turn(only, wanted.has(only))
          tell()
        }
        if (searches) {
          setOpen('search')
          tell()
        }
        if (box.classList.contains('scrolled')) timers.push(setTimeout(() => {
          frame.classList.remove('on')
          change(() => draw())
        }, 2600))
      }
      let arrive = 0
      if (travels) {
        const spot = spotOf(only)
        flipped(only, () => show(target, spot, removes && !wanted.has('ads') && only, leaf))
        look(only, own)
        arrive = element.dataset.crop ? CUT - 40 : ARRIVES
      } else if (only === 'quick-search' && !searches) look(null)
      else if (only && !(only === 'plus-upsell' && wanted.has('ads')) && look(only, searches || own, true)) arrive = camera ? 180 : 380
      if (!searches) setOpen(null)
      if (turns) arrive = Math.max(arrive, 220)
      if (!travels) arrive = Math.max(arrive, sliding - performance.now())
      if (arrive > 0) {
        later(apply, arrive)
        waiting = only
      } else apply()
      tell()
    }

    let past = []
    let spare = null
    const drop = () => {
      spare?.remove()
      spare = null
    }
    const prepare = () => {
      if (spare || still.matches || past.length) return
      spare = twin()
      box.before(spare)
    }
    const twin = () => {
      const copy = box.cloneNode(true)
      copy.querySelectorAll(`.page:not([data-at="now"], .moving), .over${open ? `:not(.${open})` : ''}, .ring, canvas`).forEach((e) => e.remove())
      return copy
    }
    const fadeFrom = (duration = 420) => {
      if (past.at(-1)?.getAnimations()[0]?.currentTime < 200) return drop()
      const copy = spare ?? twin()
      spare = null
      if (!copy.isConnected) {
        trail(copy)
        box.after(copy)
      }
      copy.classList.add('past')
      const fading = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' })
      fading.onfinish = () => {
        copy.remove()
        past = past.filter((e) => e !== copy)
      }
      past.push(copy)
      if (past.length > 3) past.shift().remove()
    }
    const paint = (id) => {
      if (app.isConnected && theme !== id && !still.matches) fadeFrom()
      box.dataset.base = light.includes(id) ? 'light' : 'dark'
      const values = themes[id].split(' ')
      colors.forEach((name, n) => box.style.setProperty(`--${name}`, `#${values[n]}`))
      box.style.setProperty('--hint', id === 'app' ? '60%' : '80%')
    }

    const rest = () => {
      const busy = shards.busy
      shards.end()
      if (busy) slot.classList.toggle('gone', shown.has('ads'))
    }
    const fit = () => {
      app.style.setProperty('--scale', element.clientWidth / 1280)
      if (!element.dataset.crop) aim(null)
      forget()
      rest()
    }
    const toggle = (what, on) => {
      calmDown()
      change(() => draw())
      if (on && what === 'graph') {
        lay()
        for (const off of legend.querySelectorAll('.modranth-dependencies-switch:enabled[aria-pressed="false"]')) off.click()
        pick(null)
        show('project')
      }
      setOpen(on ? what : open === what ? null : open)
      look(on ? (what === 'search' ? 'quick-search' : what) : null, true)
      tell()
    }
    app.style.setProperty('--sheet', `url("${sheet}")`)
    const lineUp = (root) => {
      for (const e of root.querySelectorAll('.tile[data-n]')) {
        const size = Number(e.dataset.size ?? 32)
        e.style.cssText = `${size === 32 ? '' : `width:${size}px;height:${size}px;background-size:${size * 8}px ${size * 6}px;border-radius:${size / 4}px;margin:0;`}background-position:${-(e.dataset.n % 8) * size}px ${-Math.floor(e.dataset.n / 8) * size}px`
      }
    }
    lineUp(box)
    let map = null
    let picked = null
    const summary = find('.picked')
    const list = find('.rows')
    const rows = new Map(all('.rows .need').map((row) => [row.dataset.key, row]))
    const pick = (key) => {
      rows.get(picked)?.classList.remove('on')
      picked = key
      map.select(key)
      filter.shade(key)
      const node = pack.nodes.find((n) => n.key === key)
      summary.classList.toggle('on', !!node)
      if (!node) return
      const row = rows.get(key)
      row.classList.add('on')
      const [r, f] = [row.getBoundingClientRect(), list.getBoundingClientRect()]
      const scale = f.width / list.offsetWidth
      if (r.top < f.top) list.scrollTop -= (f.top - r.top) / scale
      else if (r.bottom > f.bottom) list.scrollTop += (r.bottom - f.bottom) / scale
      const n = node.project.icon_url
      summary.innerHTML = `${n < 0 ? mark(node) : '<i class="tile"></i>'}<div><b>${node.name}</b><span>${deep(node)}</span></div>${node.depth ? '<span class="show-graph">Open project</span>' : ''}`
      if (n >= 0) summary.firstElementChild.style.backgroundPosition = `${-(n % 8) * 40}px ${-Math.floor(n / 8) * 40}px`
    }
    const filter = pack.filter({ graph: find('.modranth-dependencies-graph'), rows, count: find('.list b'), selected: () => picked, select: pick })
    const legend = filter.element
    for (const button of legend.querySelectorAll('button')) button.tabIndex = -1
    find('.zoom').before(legend)
    const lay = () => (map ??= pack.draw(find('.modranth-dependencies-graph'), sheet, () => 36, pick))
    for (const [key, row] of rows) row.firstElementChild.addEventListener('click', () => {
      pick(key)
      map.reveal(key)
    })
    for (const key of all('[data-zoom]')) key.addEventListener('click', () => (key.dataset.zoom === 'expand' ? map.fit() : map.zoomBy(key.dataset.zoom === 'plus' ? 1.3 : 1 / 1.3)))
    find('.show-graph').addEventListener('click', ({ isTrusted }) => {
      pack.wheel = isTrusted
      toggle('graph', true)
    })
    for (const part of box.querySelectorAll('.close, .shade, .clear, .cancel')) part.addEventListener('click', () => (open === 'win' ? more.shut() : toggle(open, false)))
    const hint = (detail) => element.dispatchEvent(new CustomEvent('hint', { detail }))
    const update = () => {
      chosen.forEach((name) => awake.add(name))
      setBack('updated')
      toggle('updates', false)
      look('version-check')
    }
    const settleLine = (work, name) => {
      change(() => {
        work()
        return draw()
      })
      mark()
      look('version-check')
      tell()
      if (name) hint(name)
    }
    const undo = () => settleLine(() => setBack(updated ? 'back' : 'updated'), updated ? 'back' : 'again')
    const fix = () => settleLine(() => {
      awake.add('Odd Compass')
      fill(updated)
    }, 'fixed')
    find('.undo').addEventListener('click', undo)
    find('.hide').addEventListener('click', () => settleLine(() => (last = null)))
    find('.turn-on').addEventListener('click', fix)
    find('.ignore').addEventListener('click', () => settleLine(() => (ignored = true)))
    for (const part of all('[data-tip]')) part.addEventListener('click', () => hint(part.dataset.tip))
    shelf.forEach(([, , , , , , , , first, more], n) => {
      if (!more) return
      const shot = all('.shot')[n]
      const names = [first, ...more]
      const [back, on] = shot.querySelectorAll('button')
      let at = 0
      const go = (by) => {
        at += by
        shot.querySelector('img').src = picture(`${names[at]}.webp`)
        back.disabled = at === 0
        on.disabled = at === names.length - 1
        shot.classList.toggle('moved', at > 0)
        shot.querySelectorAll('.where i').forEach((mark, k) => mark.classList.toggle('now', k === at))
      }
      back.addEventListener('click', () => go(-1))
      on.addEventListener('click', () => go(1))
    })
    find('.looks').addEventListener('click', () => {
      const next = !box.dataset.pictures
      if (element.dataset.crop) cut(() => {
        setPictures(next)
        aim(next ? spots.pictures : null)
      })
      else {
        if (!still.matches) fadeFrom(200)
        setPictures(next)
      }
      look(next ? 'pictures' : null)
      hint(box.dataset.pictures ? 'pictures' : 'list')
    })
    for (const tag of turns) tag.addEventListener('click', () => {
      const { name } = tag.dataset
      if (!chosen.delete(name)) chosen.add(name)
      mark()
    })
    everyone.addEventListener('click', () => {
      always = !everyone.classList.contains('on')
      pickAll(always)
    })
    find('.update-all').addEventListener('click', () => toggle('updates', true))
    find('.do-update').addEventListener('click', update)
    fill(false)
    mark()
    for (const part of all('[data-to]')) part.addEventListener('click', () => show(part.dataset.to))
    box.addEventListener('click', ({ target }) => {
      const part = target.closest('[data-do]')
      if (!part) more?.away(target)
      else if (more) more.run(part.dataset.do, part)
      else load().then(() => more?.run(part.dataset.do, part))
    })

    new ResizeObserver(fit).observe(element)
    fit()
    arrange()
    paint(theme)
    draw()
    const warm = () => (ad.complete ? shards.warm() : ad.addEventListener('load', shards.warm, { once: true }))
    const ahead = (name = 'project') => {
      const early = find(`.main .page[data-page="${name}"]`)
      early.classList.add('early')
      setTimeout(() => early.classList.remove('early'), 1200)
    }

    const follow = () => {
      if (!element.dataset.crop) return
      turnTo(more.spotOf(more.scene()))
      if (camera && !more.next()) back = setTimeout(aim, 3000, null)
    }
    const refill = (old) => {
      if (old) last = null
      fill(updated && !old)
      mark()
    }
    const core = { box, find, all, icons, icon, image, glyph, tick, plate, modCard, field, head, pills, kindLine, searchLine, searchTools, toolLine, itemList, item, inMain, discoverSide, content, counts, mods, instances, lineUp, wanted, awake, asleep, patched, leaves, place, later, calmDown, change, draw, leave, refill, fadeFrom, forget, adopt, show, turnLeaf, setOpen, placeOf, follow, tell, still, page: () => page, open: () => open, hint: (name) => hint(name) }

    return {
      set(feature, on, together = false) {
        if (wanted.has(feature) === !!on) return
        several ||= together
        if (on) wanted.add(feature)
        else wanted.delete(feature)
        if (!changed.size) queueMicrotask(settle)
        changed.add(feature)
      },
      theme(id) {
        if (!themes[id] || id === theme) return
        paint(id)
        theme = id
        tell()
      },
      show,
      prepare,
      ahead,
      warm,
      lay,
      part: find,
      node: (name) => all('.modranth-dependencies-node')[pack.nodes.findIndex((n) => n.name === name)],
      point,
      fit,
      look: (name) => look(name, true),
      visit,
      letGo,
      graph: (on = true) => {
        pack.wheel = false
        toggle('graph', on)
      },
      search: (on = true) => toggle('search', on),
      update: () => ({ open: update, done: undo }[state().updates] ?? (() => toggle('updates', true)))(),
      fix,
      close: () => (open === 'win' ? more.shut() : open && toggle(open, false)),
      load,
      next: () => {
        const part = more?.next()?.[1]
        return part ? find(part) : null
      },
      step: () => more?.step(),
      state,
      themes: Object.keys(themes),
    }
  }
}
