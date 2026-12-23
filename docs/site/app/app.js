{
  const colors = ["s1", "s2", "s3", "s4", "s5", "t1", "t2", "t3", "div", "brand", "nav", "navt", "high", "on", "stroke", "tab", "tabt", "plus", "link", "blue", "orange", "red", "line", "btn", "sbd", "avatar", "low", "top", "fade", "fabric", "forge", "neoforge", "quilt"]
  const themes = {
    "app": '16181c 1d1f23 27292e 34363c 42444a ffffff b0bac5 96a2b0 34363c 1bd96a 1bd96a40 1bd96a 1bd96a40 000000 0e6d35 235e40 1bd96a c78aff 4f9cff 4f9cff ffa347 ff496e 9bffa014 ffffff14 c1bed11f ffffff26 0e231333 3789491a 171d1e dbb69b 959eef f99e6b c796f9',
    "nord": '242933 2a303c 2e3440 3b4252 434c5e eceff4 d8dee9 a5afc0 3b4252 88c0d0 88c0d026 88c0d0 88c0d026 2e3440 446068 40505d 88c0d0 b48ead 81a1c1 81a1c1 da957e bf616a c4e0e814 ffffff14 c1bed11f ffffff26 161f2133 5679831a 21272f dbb69b a1a9f1 f99e6b c999f9',
    "dracula": '191a21 21222c 282a36 343746 44475a f8f8f2 e0e0da a9adc4 343746 bd93f9 bd93f921 bd93f9 bd93f921 282a36 5f4a7d 443e5b bd93f9 ff79c6 8be9fd 8be9fd ffb86c ff5555 dec9fc14 ffffff14 c1bed11f ffffff26 1e182833 775d9d1a 1a1a22 dbb69b 959eef f99e6b c796f9',
    "one-dark": '1b1f23 21252b 282c34 2f343e 3e4451 d7dae0 abb2bf 9da5b4 2f343e 61afef 61afef24 61afef 61afef24 21252b 315878 334659 61afef c678dd 56b6c2 56b6c2 d19a66 e06c75 b0d7f714 ffffff14 c1bed11f ffffff26 101c2633 3d6e971a 191e24 dbb69b 959eef f99e6b c796f9',
    "kanagawa": '16161d 1a1a22 1f1f28 2a2a37 363646 dcd7ba c8c093 9e9b8c 2a2a37 7e9cd8 7e9cd826 7e9cd8 7e9cd826 1f1f28 3f4e6c 33394d 7e9cd8 957fb8 7fb4ca 7fb4ca ffa066 e46876 bfceec14 ffffff14 c1bed11f ffffff26 14192333 4f62881a 16171e dbb69b 959eef f99e6b c796f9',
    "synthwave-84": '1a1625 211c30 262335 34294f 463465 ffffff e0d8f0 a99fc5 34294f ff7edb ff7edb33 ff7edb ff7edb33 262335 803f6e 5c3a5e ff7edb b893ce 36f9f6 36f9f6 ff8b39 fe4450 ffbfed14 ffffff14 c1bed11f ffffff26 29142333 a14f8a1a 1d1625 dbb69b 959eef f99e6b c796f9',
    "monokai": '1a1b17 1e1f1c 272822 34352f 414339 f8f8f2 cfcfc2 a59f85 34352f a6e22e a6e22e40 a6e22e a6e22e40 272822 537117 4d6026 a6e22e ae81ff 66d9ef 66d9ef fd971f f92672 d3f19714 ffffff14 c1bed11f ffffff26 1b240733 698e1d1a 1a1d14 dbb69b 959eef f99e6b c796f9',
    "night-owl": '010e1a 011627 0b2942 13344f 1d3b53 d6deeb c5cfdd 8ba3bb 13344f 82aaff 82aaff2e 82aaff 82aaff2e 011627 415580 26476d 82aaff c792ea 7fdbca 7fdbca f78c6c ef5350 c1d5ff14 ffffff14 c1bed11f ffffff26 151b2933 526ba11a 05111d dbb69b 959eef f99e6b c796f9',
    "ayu-mirage": '171b24 1f2430 242936 2d3240 3a4050 f0ede4 cccac2 9da1a8 2d3240 ffcc66 ffcc6640 ffcc66 ffcc6640 1f2430 806633 665a44 ffcc66 d4bfff 73d0ff 73d0ff ffa659 f28779 ffe6b314 ffffff14 c1bed11f ffffff26 29211033 a181401a 1b1c20 dbb69b 959eef f99e6b c796f9',
    "github-dark": '010409 0d1117 161b22 21262d 30363d f0f6fc c9d1d9 8b949e 21262d 4493f8 4493f821 4493f8 4493f821 010409 224a7c 1f334d 4493f8 a371f7 58a6ff 58a6ff db6d28 f85149 a2c9fc14 ffffff14 c1bed11f ffffff26 0b182833 2b5d9c1a 03080f dbb69b 959eef f99e6b c796f9',
    "catppuccin-frappe": '232634 292c3c 303446 414559 51576d c6d0f5 b5bfe2 abb4d5 414559 ca9ee6 ca9ee61a ca9ee6 ca9ee61a 232634 654f73 494560 ca9ee6 ca9ee6 8caaee 8caaee ef9f76 e78284 e5cff314 ffffff14 c1bed11f ffffff26 20192533 7f64911a 222331 dbb69b a8aff2 f99e6b cda1fa',
    "catppuccin-macchiato": '181926 1e2030 24273a 363a4f 494d64 cad3f5 b8c0e0 a5adcb 363a4f c6a0f6 c6a0f630 c6a0f6 c6a0f630 181926 63507b 4d4569 c6a0f6 c6a0f6 8aadf4 8aadf4 f5a97f ed8796 e3d0fb14 ffffff14 c1bed11f ffffff26 201a2733 7d659b1a 1a1926 dbb69b 969fef f99e6b c796f9',
    "catppuccin-mocha": '11111b 181825 1e1e2e 313244 45475a cdd6f4 bac2de a6adc8 313244 cba6f7 cba6f740 cba6f7 cba6f740 11111b 66537c 52476a cba6f7 cba6f7 89b4fa 89b4fa fab387 f38ba8 e5d3fb14 ffffff14 c1bed11f ffffff26 201b2833 80699c1a 14131e dbb69b 959eef f99e6b c796f9',
    "rose-pine": '13111c 191724 1f1d2e 26233a 403d52 e0def4 cfcce4 9894b2 26233a ebbcba ebbcba40 ebbcba ebbcba40 191724 765e5d 5c4d58 ebbcba c4a7e7 9ccfd8 9ccfd8 f6c177 eb6f92 f5dedd14 ffffff14 c1bed11f ffffff26 261e1e33 9476751a 17141c dbb69b 959eef f99e6b c796f9',
    "rose-pine-moon": '1c1a2c 232136 2a273f 393552 44415a e0def4 cfcce4 a39fbe 393552 ea9a97 ea9a972e ea9a97 ea9a972e 232136 754d4c 564153 ea9a97 c4a7e7 9ccfd8 9ccfd8 f6c177 eb6f92 f5cdcb14 ffffff14 c1bed11f ffffff26 25191833 93615f1a 1e1a28 dbb69b 959eef f99e6b c796f9',
    "tokyo-night": '101018 16161e 1a1b26 292e42 3b4261 c0caf5 a9b1d6 8d95be 292e42 7aa2f7 7aa2f736 7aa2f7 7aa2f736 16161e 3d517c 343f5e 7aa2f7 bb9af7 7dcfff 7dcfff ff9e64 f7768e bdd1fb14 ffffff14 c1bed11f ffffff26 141a2833 4d669c1a 11121b dbb69b 959eef f99e6b c796f9',
    "tokyo-night-storm": '1b1e2d 1f2335 24283b 2f344d 3b4261 c0caf5 a9b1d6 969ec8 2f344d 7aa2f7 7aa2f721 7aa2f7 7aa2f721 1f2335 3d517c 343f5f 7aa2f7 bb9af7 7dcfff 7dcfff ff9e64 f7768e bdd1fb14 ffffff14 c1bed11f ffffff26 141a2833 4d669c1a 1a1d2c dbb69b 959eef f99e6b c796f9',
    "gruvbox-dark": '1d2021 232627 282828 3c3836 504945 fbf1c7 ebdbb2 bdae93 3c3836 fabd2f fabd2f40 fabd2f fabd2f40 282828 7d5f18 67552a fabd2f d3869b 83a598 83a598 fe8019 fb4934 fdde9714 ffffff14 c1bed11f ffffff26 281e0833 9e771e1a 1f201c dbb69b 959eef f99e6b c796f9',
    "everforest-dark": '1e2326 272e33 2d353b 3d484d 475258 e6dcc4 d3c6aa acb8af 3d484d a7c080 a7c08026 a7c080 a7c08026 2d353b 546040 455149 a7c080 d699b6 7fbbb3 7fbbb3 e69875 e67e80 d3e0c014 ffffff14 c1bed11f ffffff26 1b1f1433 6979511a 1d2222 dbb69b a8aff2 f99e6b cda1fa',
    "solarized-dark": '00212b 002b36 073642 0f4350 1f5361 eee8d5 aebbbb 9babad 0f4350 47b9af 47b9af1a 47b9af 47b9af1a 002b36 245d58 114a52 47b9af 6c71c4 409fe7 409fe7 f1703f e33a35 a3dcd714 ffffff14 c1bed11f ffffff26 0b1e1c33 2d756e1a 022028 dbb69b 99a2f0 f99e6b c796f9',
    "lush-caves": '0f150d 151f12 1c2919 263622 33472d eef6e4 c8d8b8 9bb08a 263622 f5b041 f5b04140 f5b041 f5b04140 151f12 7b5821 5d5225 f5b041 d58ae0 5fb0d6 5fb0d6 f08a3c ef6461 fad8a014 ffffff14 c1bed11f ffffff26 271c0a33 9a6f291a 14160c dbb69b 959eef f99e6b c796f9',
    "deep-dark": '05080b 0a0f14 0f161d 16212b 1f2e3b d6f1f5 a9c6cc 7d98a0 16212b 29dfeb 29dfeb40 29dfeb 29dfeb40 05080b 157076 17525b 29dfeb 8f7cf2 3b8fd9 3b8fd9 f2a14b f2556b 94eff514 ffffff14 c1bed11f ffffff26 07242633 1a8c941a 050e10 dbb69b 959eef f99e6b c796f9',
    "redstone": '121212 191919 202020 2c2c2c 3a3a3a f2f2f2 c4c4c4 9a9a9a 2c2c2c fd5a4f fd5a4f1a fd5a4f fd5a4f1a 121212 7f2d28 482a28 fd5a4f b580ff 4f9cff 4f9cff ffa040 ff6b8b feada714 ffffff14 c1bed11f ffffff26 280e0d33 9f39321a 161111 dbb69b 959eef f99e6b c796f9',
    "nether": '140a0a 1d0f0f 271414 361b1b 4a2424 fbe9e4 e0c4bc b5948a 361b1b ff7a1a ff7a1a38 ff7a1a ff7a1a38 1d0f0f 803d0d 613016 ff7a1a c77dff 5aa9e6 5aa9e6 ffb347 ff4d4d ffbd8d14 ffffff14 c1bed11f ffffff26 29140433 a14d101a 180c09 dbb69b 959eef f99e6b c796f9',
    "warped-forest": '0b1414 101c1c 152626 1c3434 264545 e2fbf6 b9dcd5 8ab1a9 1c3434 2ed3b7 2ed3b740 2ed3b7 2ed3b740 0b1414 176a5c 1d5a52 2ed3b7 c084fc 4fb3ff 4fb3ff f5a442 ff5c7a 97e9db14 ffffff14 c1bed11f ffffff26 07221d33 1d85731a 0a1716 dbb69b 959eef f99e6b c796f9',
    "the-end": '0c0a12 120f1b 191425 241d35 33294a f6f3d8 d8d3b8 a9a3ba 241d35 b57cff b57cff30 b57cff b57cff30 120f1b 5b3e80 402e5c b57cff e08cff 5ed6c4 5ed6c4 ffb454 ff5c8a dabeff14 ffffff14 c1bed11f ffffff26 1d142933 724ea11a 0f0c17 dbb69b 959eef f99e6b c796f9',
    "hackerman": '000000 040804 081008 0f1f0f 173017 33ff33 22cc22 1f9e1d 0f1f0f 33ff33 33ff3340 33ff33 33ff3340 000000 1a801a 155815 33ff33 cc66ff 33ccff 33ccff ffb000 ff3333 99ff9914 ffffff14 c1bed11f ffffff26 08290833 20a1201a 020802 dbb69b 959eef f99e6b c796f9',
    "github-light": 'eff2f5 f6f8fa ffffff ffffff d1d9e0 1f2328 2f353d 59636e d1d9e0 0969da 0969da ffffff 0969da40 ffffff 06448e b5d2f4 0e57ad 8250df 0550ae 0550ae bc4c00 cf222e 03204126 ffffff80 a1a1a159 0000001a 0969da1a 0969da12 d8e4f2 8a7b71 5b6197 dc895c 8b61b4',
    "catppuccin-latte": 'dce0e8 e6e9ef eff1f5 f6f7f9 ccd0da 4c4f69 51546c 56596e ccd0da 8839ef 8839ef ffffff 8839ef40 ffffff 58259b d0baf3 614798 8839ef 0651df 0651df f55f08 d20f39 29114826 ffffff80 a1a1a159 0000001a 8839ef1a 8839ef12 d4cfe9 807269 5b6197 cd7f56 845cab',
    "rose-pine-dawn": 'f2e9e1 f7f0ea faf4ed fffaf3 dfdad9 464261 575279 625e7b dfdad9 b4637a b4637a ffffff b4637a40 ffffff 75404f e5c9cb 77516c 907aa9 286983 286983 d58915 b4637a 361e2526 ffffff80 a1a1a159 0000001a b4637a1a b4637a12 ecdcd7 82746a 5b6197 d18257 875eaf',
    "tokyo-night-day": 'd0d5e3 dadde7 e1e2e7 e9e9ec c4c8da 284fad 3f4a82 42518c c4c8da 2e7de9 2e7de9 ffffff 2e7de940 ffffff 1e5197 abc4e8 284fad 9854f1 006183 006183 b15c00 f52a65 0e264626 ffffff80 a1a1a159 0000001a 2e7de91a 2e7de912 c0cce4 756960 5b6197 bf7750 79549d',
    "gruvbox-light": 'ebdbb2 f2e5bc fbf1c7 f9f5d7 d5c4a1 282828 3c3836 635951 d5c4a1 b57614 b57614 fbf1c7 b5761440 fbf1c7 764d0d e6cc91 76531d 8f3f71 076678 076678 af3a03 9d0006 36230626 ffffff80 a1a1a159 0000001a b576141a b5761412 e6d1a2 807269 5b6197 cd7f56 845cab',
    "everforest-light": 'e6e2cc efebd4 fdf6e3 fffbef e0dcc7 4a555b 4f5d65 546254 e0dcc7 849700 849700 ffffff 84970040 ffffff 566200 d9d99f 596544 df69ba 006996 006996 e97214 f85552 282d0026 ffffff80 a1a1a159 0000001a 8497001a 84970012 dcdbb8 83756b 5b6197 d18257 885fb0',
    "solarized-light": 'eee8d5 f5efdc fdf6e3 fffbf0 e4dcc5 073642 4a5f66 4f646c e4dcc5 2aa198 2aa198 fdf6e3 2aa19840 fdf6e3 1b6963 beddcd 176669 6c71c4 006aa9 006aa9 cb4b16 dc322f 0d302e26 ffffff80 a1a1a159 0000001a 2aa1981a 2aa19812 dae1cf 83756b 5b6197 d18257 885fb0',
    "cherry-grove": 'f3dde4 f8e7ec fdf2f5 fff8fa ecc9d4 3d1f2b 55303f 795161 ecc9d4 d94f82 d94f82 ffffff d94f8240 ffffff 8d3355 f2c1d2 93395b 9b5bc4 3261a3 3261a3 d9733a c8324f 41182726 ffffff80 a1a1a159 0000001a d94f821a d94f8212 f0cfda 82746a 5b6197 d18257 875eaf',
    "pale-garden": 'dcdcd6 e7e7e2 f1f1ed f8f8f5 cfcfc7 2a2b28 3d3e3a 595a54 cfcfc7 d17018 d17018 ffffff d1701840 ffffff 884910 e7caad 86511f 7a6788 466273 466273 c18311 b8403a 3f220726 ffffff80 a1a1a159 0000001a d170181a d1701812 dbd1c3 807269 5b6197 cd7f56 845cab',
    "desert": 'e9dcb8 f0e5c6 f7efd8 fcf7e8 dccb9c 3b2f18 4f4024 6a5736 dccb9c 5a8f3c 5a8f3c ffffff 5a8f3c40 ffffff 3b5d27 c8d2a9 4c642c 8a5aa0 08658c 08658c d07a2a b8462e 1b2b1226 ffffff80 a1a1a159 0000001a 5a8f3c1a 5a8f3c12 dbd4ac 7f7168 5b6197 cd7f56 835ba9',
    "frozen-peaks": 'd9e4ee e4ecf4 f0f5fa f9fbfd c9d7e5 1d2a3a 2f3f52 4b5f75 c9d7e5 3a8fd1 3a8fd1 ffffff 3a8fd140 ffffff 265d88 b9d6ee 2d628d 7a5cc4 1e64a7 1e64a7 d77a2e c4384a 112b3f26 ffffff80 a1a1a159 0000001a 3a8fd11a 3a8fd112 c9dbeb 82746a 5b6197 d18257 875eaf',
    "windows-98": '008484 c0c0c0 c0c0c0 dfdfdf 808080 000000 000000 000000 808080 000080 000080 ffffff 00008040 ffffff 000053 8686ad 000060 800080 0000c0 0000c0 b45900 c00000 00002626 ffffff80 a1a1a159 0000001a c0c0c0 c0c0c0 c0c0c0 5c524c 474c76 9c6141 5f427a',
    "hot-dog-stand": 'ff0000 ffff00 ffff00 ffffff e0e000 000000 000000 300000 e0e000 000000 000000 ffff00 00000040 ffff00 000000 b3b300 000000 800080 0000ff 0000ff f07000 c00000 00000026 ffffff80 a1a1a159 0000001a ffff00 ffff00 ffff00 84766c 5b6197 d38458 885fb0',
  }
  const light = ["github-light", "catppuccin-latte", "rose-pine-dawn", "tokyo-night-day", "gruvbox-light", "everforest-light", "solarized-light", "cherry-grove", "pale-garden", "desert", "frozen-peaks", "windows-98", "hot-dog-stand"]
  const icons = {
    right: "<path d=\"m9 18 6-6-6-6\"/>",
    left: "<path d=\"m15 18-6-6 6-6\"/>",
    down: "<path d=\"m6 9 6 6 6-6\"/>",
    newgroup: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M8 12h8\"/><path d=\"M12 8v8\"/>",
    clock: "<path d=\"M12 6v6l2.422 1.211\"/><path d=\"m18 21-3-3\"/><path d=\"m21 18-3 3v-6\"/><path d=\"M21.83 13.849a10 10 0 1 0-8.565 8.073\"/>",
    updown: "<path d=\"m7 15 5 5 5-5\"/><path d=\"m7 9 5-5 5 5\"/>",
    tree: "<path d=\"M8 5h13\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"M3 10a2 2 0 0 0 2 2h3\"/><path d=\"M3 5v12a2 2 0 0 0 2 2h3\"/>",
    filter: "<path d=\"M13.354 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14v6a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341l1.218-1.348\"/><path d=\"M16 6h6\"/><path d=\"M19 3v6\"/>",
    bug: "<path d=\"M12 20v-9\"/><path d=\"M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M21 21a4 4 0 0 0-3.81-4\"/><path d=\"M21 5a4 4 0 0 1-3.55 3.97\"/><path d=\"M22 13h-4\"/><path d=\"M3 21a4 4 0 0 1 3.81-4\"/><path d=\"M3 5a4 4 0 0 0 3.55 3.97\"/><path d=\"M6 13H2\"/><path d=\"m8 2 1.88 1.88\"/><path d=\"M9 7.13V6a3 3 0 1 1 6 0v1.13\"/>",
    both: "<path d=\"M10 14v4\"/><path d=\"M18 5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h7\"/><path d=\"M7 18h4\"/><rect x=\"15\" y=\"9\" width=\"7\" height=\"12\" rx=\"2\"/>",
    terminal: "<path d=\"m7 11 2-2-2-2\"/><path d=\"M11 13h4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/>",
    copy: "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>",
    filecode: "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 12.5 8 15l2 2.5\"/><path d=\"m14 12.5 2 2.5-2 2.5\"/>",
    network: "<rect x=\"16\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"2\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"6\" rx=\"1\"/><path d=\"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3\"/><path d=\"M12 12V8\"/>",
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
    crown: "<path d=\"m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14\"/>",
    ban: "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"4.93\" x2=\"19.07\" y1=\"4.93\" y2=\"19.07\"/>",
    drive: "<line x1=\"22\" x2=\"2\" y1=\"12\" y2=\"12\"/><path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/><line x1=\"6\" x2=\"6.01\" y1=\"16\" y2=\"16\"/><line x1=\"10\" x2=\"10.01\" y1=\"16\" y2=\"16\"/>",
    dots: "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/><circle cx=\"5\" cy=\"12\" r=\"1\"/>",
    download: "<path d=\"M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4\"/>",
    heart: "<path d=\"M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z\"/>",
    monitor: "<path d=\"M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z\"/>",
    calendar: "<path d=\"M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z\"/>",
    play: "<polygon points=\"5 3 19 12 5 21 5 3\"></polygon>",
    settings: "<circle cx=\"12\" cy=\"12\" r=\"3\"></circle><path d=\"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z\"></path>",
    compass: "<circle cx=\"12\" cy=\"12\" r=\"10\"></circle><polygon points=\"16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76\"></polygon>",
    server: "<rect x=\"2\" y=\"2\" width=\"20\" height=\"8\" rx=\"2\" ry=\"2\"></rect><rect x=\"2\" y=\"14\" width=\"20\" height=\"8\" rx=\"2\" ry=\"2\"></rect><line x1=\"6\" y1=\"6\" x2=\"6.01\" y2=\"6\"></line><line x1=\"6\" y1=\"18\" x2=\"6.01\" y2=\"18\"></line>",
    plus: "<line x1=\"12\" y1=\"5\" x2=\"12\" y2=\"19\"></line><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"></line>",
    minus: "<line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"></line>",
    square: "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" ry=\"2\"></rect>",
    x: "<line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"></line><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"></line>",
    globe: "<circle cx=\"12\" cy=\"12\" r=\"10\"></circle><line x1=\"2\" y1=\"12\" x2=\"22\" y2=\"12\"></line><path d=\"M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z\"></path>",
    house: "<path d=\"M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"></path><polyline points=\"9 22 9 12 15 12 15 22\"></polyline>",
    dollar: "<line x1=\"12\" y1=\"1\" x2=\"12\" y2=\"23\"></line><path d=\"M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6\"></path>",
    sliders: "<line x1=\"4\" y1=\"21\" x2=\"4\" y2=\"14\"></line><line x1=\"4\" y1=\"10\" x2=\"4\" y2=\"3\"></line><line x1=\"12\" y1=\"21\" x2=\"12\" y2=\"12\"></line><line x1=\"12\" y1=\"8\" x2=\"12\" y2=\"3\"></line><line x1=\"20\" y1=\"21\" x2=\"20\" y2=\"16\"></line><line x1=\"20\" y1=\"12\" x2=\"20\" y2=\"3\"></line><line x1=\"1\" y1=\"14\" x2=\"7\" y2=\"14\"></line><line x1=\"9\" y1=\"8\" x2=\"15\" y2=\"8\"></line><line x1=\"17\" y1=\"16\" x2=\"23\" y2=\"16\"></line>",
    library: "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"></path><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"></path>",
    issues: "<path d=\"M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z\"></path><line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"13\"></line><line x1=\"12\" y1=\"17\" x2=\"12.01\" y2=\"17\"></line>",
    external: "<path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"></path><polyline points=\"15 3 21 3 21 9\"></polyline><line x1=\"10\" y1=\"14\" x2=\"21\" y2=\"3\"></line>",
    code: "<polyline points=\"16 18 22 12 16 6\"></polyline><polyline points=\"8 6 2 12 8 18\"></polyline>",
    book: "<path d=\"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z\"></path><path d=\"M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z\"></path>",
    commit: "<circle cx=\"12\" cy=\"12\" r=\"4\"></circle><line x1=\"1.05\" y1=\"12\" x2=\"7\" y2=\"12\"></line><line x1=\"17.01\" y1=\"12\" x2=\"22.96\" y2=\"12\"></line>",
    bookmark: "<path d=\"M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\"></path>",
    expand: "<polyline points=\"15 3 21 3 21 9\"></polyline><polyline points=\"9 21 3 21 3 15\"></polyline><line x1=\"21\" y1=\"3\" x2=\"14\" y2=\"10\"></line><line x1=\"3\" y1=\"21\" x2=\"10\" y2=\"14\"></line>",
    forge: "<path d=\"M3 8h7V6h11v2c-4 0-6 2.5-6 5 0 1.5 1.5 2.5 2.5 5H7c1-2.5 2.5-3.5 2.5-5C6 13 3 11.5 3 8z\"/>",
    fabric: "<path d=\"m13.5 3.2 7.3 7.3-9.7 9.7a1.8 1.8 0 0 1-2.5 0l-4.8-4.8a1.8 1.8 0 0 1 0-2.5zM10.5 6.2l7.3 7.3\"/>",
    quilt: "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><path d=\"m17.5 12.8 4.7 4.7-4.7 4.7-4.7-4.7z\"/>",
    search: "<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"m21 21-6-6\"/>",
    wide: "<path d=\"m19 9-7 7-7-7\"/>",
    upgrade: "<path d=\"M9 19h6M9 15v-3H5l7-7 7 7h-4v3z\"/>",
  }

  const base = new URL('images/', document.currentScript.src)
  const picture = (name) => new URL(name, base).href
  const icon = (name, size = 20, more = '') => `<svg class="i ${more}" width="${size}" height="${size}" viewBox="0 0 24 24">${icons[name]}</svg>`
  const sliders = '<svg class="i full" width="24" height="24" viewBox="0 0 24 24"><path d="M3 4H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 5a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM21 11H9.899a5 5 0 0 1 0 2H21a1 1 0 0 0 0-2zM2 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM3 18H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 19a3 3 0 1 1 6 0a3 3 0 1 1-6 0z"/></svg>'
  const image = (name, more = '') => `<img src="${picture(name)}" alt="" ${more}>`

  const instances = [
    ['lantern', 'Lantern Valley', 'Fabric 26.4.1', '2 hours ago'],
    ['deep', 'Deep and Down', 'NeoForge 1.21.1', '26 hours ago'],
    ['sky', 'Skyport', 'Fabric 1.21.11', '3 days ago'],
    ['winter', 'Winter World', 'Forge 1.20.1', '8 days ago'],
    ['build', 'Building with Friends', 'Fabric 26.4.1', '14 days ago'],
    ['test', 'Shader Test', 'Fabric 26.4', '20 days ago'],
  ]
  const friends = ['mossy_fox', 'pixelwren', 'cobalt_owl']
  const news = [
    ['n0', 'The winter update is here', 'New biomes and a lot of snow.', 'December 18, 2026'],
    ['n1', 'Ten modpacks for long evenings', 'Our picks for the holidays.', 'December 11, 2026'],
  ]
  const mods = [
    ['spool', 'Loomcraft API', 'tessel', 'Shared hooks and small helpers for other mods, and the<br>intercompatibility code they would otherwise write.', ['both', 'Library', 'fabric'], '184.62M', '21.4K', '25 hours ago'],
    ['bolt', 'Quickstep', 'ninefold', 'Draws the world with far less work for your graphics card.<br>Configuration is optional, steady frames are not.', ['client', 'Optimization', 'fabric', 'neoforge', 'quilt'], '141.87M', '26.3K', '9 days ago'],
    ['gem', 'Glasswork Shaders', 'palewater', 'Loads shader packs and switches between them on the fly.<br>Troubleshooting mode included.', ['client', 'Decoration', 'Optimization', 'fabric', 'neoforge', '+1'], '96.41M', '18.9K', '4 days ago'],
    ['lantern', 'Little Lanterns', 'fernhollow', 'Paper lamps, candles and little lanterns for quiet evenings.<br>Handcrafted, glowing, and they sway in the wind', ['both', 'Decoration', 'Game Mechanics', 'Utility', 'fabric', '+2'], '24.58M', '8,300', '3 days ago'],
  ]
  const needs = [
    ['spool', 'Loomcraft API', 'Required'],
    ['orb', 'Softglow Lib', 'Required'],
    ['gear', 'Cogwork Config', 'Optional'],
    ['book', 'Fieldnotes', 'Optional'],
  ]
  const packs = [['lantern', 'Lantern Valley'], ['sky', 'Skyport'], ['winter', 'Winter World'], ['build', 'Lanterns and Tea']]
  const found = [
    ['p-lantern', 'Little Lanterns', 'Mod', '24.58M'],
    ['p-orb', 'Lantern Lights', 'Mod', '9.12M'],
    ['i-lantern', 'Lantern Valley', 'Modpack', '5.12M'],
    ['i-build', 'Lanterns and Tea', 'Modpack', '640K'],
  ]
  const loaders = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }
  const places = { both: ['globe', 'Client and server'], client: ['monitor', 'Client'] }
  const tag = (name) => (loaders[name] ? `<span class="tag" style="color:var(--${name})">${icon(name, 16)}${loaders[name]}</span>` : places[name] ? `<span class="tag">${icon(places[name][0], 16)}${places[name][1]}</span>` : `<span class="tag flat">${name}</span>`)
  const chip = (name, sign, tint = 'var(--t3)', more = '') => `<span class="chip" ${more}><span style="color:${tint}">${icon(sign, 16)}</span>${name}<i>${icon('ban', 16)}</i></span>`
  const fold = (name, inside) => `<div class="fold" data-of="${name}"><div>${inside}</div></div>`

  const edges = [
    ['required', 'M27 37.4L81.1 5.3'], ['required', 'M27 64L125.1 87.6'], ['optional', 'M-37 50.1L-116.3 34.5'], ['optional', 'M-1.2 24.4L5.4-30.8'], ['required', 'M149.3 72L143.3 24'],
    ['required', 'M-121.2 24L-80.5 14.5Q-66.8 11.4-53.1 8.7L109.9-22.6'], ['embedded', 'M-139.6 7.2L-132-39.3'], ['required', 'M-27.3-54.5L-117.2 10.4'], ['required', 'M33.6-73L110.3-39.4'], ['optional', 'M-10.4-84L-96.5-89.3'],
  ]
  const nodes = [['lantern', 'Little Lanterns', -5.038, 56.36, 32], ['spool', 'Loomcraft API', 136.859, -27.731, 22], ['orb', 'Softglow Lib', 151.989, 94.009, 22], ['gear', 'Cogwork Config', -143.242, 29.172, 22], ['book', 'Fieldnotes', 11.618, -82.587, 22], ['drop', 'Inkwell', -123.456, -91.037, 22]]
  const tree = [['lantern', 'Little Lanterns', 'This project'], ...needs, ['drop', 'Inkwell', 'Optional, 2 levels deep']]

  let count = 0
  const graph = () => {
    const id = `mapp-${++count}`
    const kinds = ['required', 'optional', 'embedded']
    return `<svg width="894" height="617" viewBox="0 0 894 617"><defs>${kinds.map((k) => `<marker id="${id}-${k}" markerWidth="9" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="tip ${k}" d="M0 0 9 4 0 8Z"/></marker>`).join('')}${[32, 22].map((r) => `<clipPath id="${id}-${r}"><rect x="-${r}" y="-${r}" width="${r * 2}" height="${r * 2}" rx="${r / 3}"/></clipPath>`).join('')}</defs>
<g transform="translate(449.134 282.681) scale(1.15)">${edges.map(([k, d]) => `<path class="edge ${k}" marker-end="url(#${id}-${k})" d="${d}"/>`).join('')}${nodes.map(([p, name, x, y, r]) => `<g class="node${r === 32 ? ' root' : ''}" transform="translate(${x} ${y})"><rect x="-${r}" y="-${r}" width="${r * 2}" height="${r * 2}" rx="${r / 3}"/><image href="${picture(`p-${p}.webp`)}" x="-${r}" y="-${r}" width="${r * 2}" height="${r * 2}" clip-path="url(#${id}-${r})"/><text y="${r + 19.3}">${name}</text></g>`).join('')}</g></svg>
<div class="legend">${kinds.map((k) => `<span><svg width="32" height="8" viewBox="0 0 32 8"><path class="edge ${k}" d="M2 4H30"/></svg>${k[0].toUpperCase()}${k.slice(1)}</span>`).join('')}</div>
<div class="zoom">${['minus', 'plus', 'expand'].map((n) => `<span class="key">${icon(n)}</span>`).join('')}</div>`
  }

  const frame = () => `
<div class="bar">
  <b class="brand">Modrinth App</b>
  <span class="round back">${icon('left')}</span><span class="round">${icon('right')}</span>
  <div class="crumbs">
    <span data-page="home">${icon('play')}<b>Home</b></span>
    <span data-page="discover">${icon('compass')}<b>Discover mods</b></span>
    <span data-page="project">${icon('play')}Home${icon('right', 20, 'next')}${image('p-lantern.webp')}<b>Little Lanterns</b></span>
  </div>
  <span class="bell">${icon('bell')}</span>
  <span class="state"><i></i>No instances running</span>
</div>
<div class="nav">
  <span class="to" data-to="home">${icon('play', 24, 'nudge')}</span>
  <span class="to" data-to="discover">${icon('compass', 24)}</span>
  <span class="to hosting">${icon('server', 24)}</span>
  <i class="rule"></i>
  ${instances.map(([id]) => `<span class="to">${image(`i-${id}.webp`)}</span>`).join('')}
  <i class="rule two"></i>
  <span class="to">${icon('plus', 24)}</span>
  <span class="space"></span>
  <span class="to">${sliders}</span>
  <span class="to">${icon('settings', 24)}</span>
  <span class="to me">${image('me.png')}</span>
</div>`

  const home = () => `
<div class="page" data-page="home">
  <h2>Jump in ${icon('wide', 20, 'up')}</h2>
  <div class="jump">
    ${instances.slice(0, 5).map(([id, name, version, played]) => `<div class="row">${image(`i-${id}.webp`)}<div><b>${name}</b><span>${version}<i></i>${played}</span></div><span class="go">${icon('play')}Play</span><span class="more">${icon('more')}</span></div>`).join('')}
  </div>
  <div class="grip"></div>
  <h2>Library</h2>
  <div class="tools"><div class="tabs"><b>Installed</b><span>Cloud</span></div><span class="space"></span><span class="ghost">${icon('newgroup')}New group</span><span class="go">${icon('plus')}New instance</span></div>
  <div class="tools second"><span class="field">${icon('search')}Search 6 instances...</span><span class="pick">${icon('clock')}Last played${icon('updown')}</span><span class="pick">${icon('tree')}Custom group${icon('updown')}</span></div>
  <span class="ghost small">${icon('filter', 16)}Add filter</span>
</div>`

  const discover = () => `
<div class="page" data-page="discover">
  <div class="tabs kinds"><span>Modpacks</span><b>Mods</b><span>Resource Packs</span><span>Data Packs</span><span>Shaders</span><span>Servers</span></div>
  <div class="tools second"><span class="field">${icon('search')}Search mods...</span><span class="pick">${icon('list')}20${icon('updown')}</span><span class="pick">${icon('sort')}Relevance${icon('updown')}</span><span class="pager"><b>1</b><span>2</span>${icon('dots', 16)}<span>4065</span><span>${icon('right')}</span></span></div>
  ${mods.map(([p, name, by, text, tags, downloads, follows, time]) => `<div class="mod">${image(`p-${p}.webp`)}<div class="what"><div><b>${name}</b><span>by ${by}</span></div><p>${text}</p></div><div class="tags">${tags.map(tag).join('')}</div><span class="mark">${icon('bookmark')}</span><span class="add-to">${icon('plus')}Add to an instance</span><div class="numbers">${icon('download')}<span>${downloads}</span>${icon('heart')}<span>${follows}</span></div><div class="time">${icon('history')}${time}</div></div>`).join('')}
</div>`

  const project = () => `
<div class="page" data-page="project">
  <div class="banner">${image('g-valley.webp')}</div>
  <div class="head">
    ${image('p-lantern.webp')}
    <div class="about"><h2>Little Lanterns</h2><p>Paper lamps, candles and little lanterns for quiet evenings.<br>Handcrafted, glowing, and they sway in the wind</p>
      <div class="counts">${icon('download')}<span>24.6M downloads</span><i></i>${icon('heart')}<span>8.3K followers</span></div>
      <div class="tags">${['Decoration', 'Game Mechanics', 'Utility'].map(tag).join('')}</div></div>
    <span class="go big">${icon('download', 24)}Install</span><span class="more big">${icon('more', 24)}</span>
    <svg class="chart" width="164.72" height="36" viewBox="0 0 176 36" preserveAspectRatio="none"><path class="area" d="M0 36L2 36L4 36L5.9 35.2L7.9 27.9L9.9 18.4L11.9 27.2L13.8 27.1L15.8 17.6L17.8 19.9L19.8 17.6L21.8 27.9L23.7 35.2L25.7 36L27.7 36L29.7 36L31.6 36L33.6 36L35.6 36L37.6 36L39.5 36L41.5 35.2L43.5 27.9L45.5 17.6L47.5 19.1L49.4 8.8L51.4 2.2L53.4 9.6L55.4 27.1L57.4 35.2L59.3 36L61.3 36L63.3 36L65.3 36L67.2 36L69.2 36L71.2 36L73.2 36L75.2 36L77.1 35.2L79.1 27.2L81.1 10.3L83.1 10.3L85 27.2L87 35.2L89 36L91 36L92.9 36L94.9 36L96.9 36L98.9 36L100.8 36L102.8 36L104.8 36L106.8 34.5L108.8 19.9L110.7 0L112.7 11.8L114.7 16.8L116.7 27.9L118.7 35.2L120.6 36L122.6 36L124.6 36L126.6 36L128.5 36L130.5 36L132.5 35.2L134.5 27.9L136.4 18.4L138.4 27.9L140.4 35.2L142.4 36L144.4 36L146.3 35.2L148.3 27.1L150.3 9.6L152.3 2.3L154.2 9.6L156.2 27.1L158.2 35.2L160.2 36L162.2 36L164.1 35.2L166.1 27.2L168.1 10.3L170.1 10.3L172 27.2L174 35.2L176 36V36H0Z"/><path class="line" d="M0 36L2 36L4 36L5.9 35.2L7.9 27.9L9.9 18.4L11.9 27.2L13.8 27.1L15.8 17.6L17.8 19.9L19.8 17.6L21.8 27.9L23.7 35.2L25.7 36L27.7 36L29.7 36L31.6 36L33.6 36L35.6 36L37.6 36L39.5 36L41.5 35.2L43.5 27.9L45.5 17.6L47.5 19.1L49.4 8.8L51.4 2.2L53.4 9.6L55.4 27.1L57.4 35.2L59.3 36L61.3 36L63.3 36L65.3 36L67.2 36L69.2 36L71.2 36L73.2 36L75.2 36L77.1 35.2L79.1 27.2L81.1 10.3L83.1 10.3L85 27.2L87 35.2L89 36L91 36L92.9 36L94.9 36L96.9 36L98.9 36L100.8 36L102.8 36L104.8 36L106.8 34.5L108.8 19.9L110.7 0L112.7 11.8L114.7 16.8L116.7 27.9L118.7 35.2L120.6 36L122.6 36L124.6 36L126.6 36L128.5 36L130.5 36L132.5 35.2L134.5 27.9L136.4 18.4L138.4 27.9L140.4 35.2L142.4 36L144.4 36L146.3 35.2L148.3 27.1L150.3 9.6L152.3 2.3L154.2 9.6L156.2 27.1L158.2 35.2L160.2 36L162.2 36L164.1 35.2L166.1 27.2L168.1 10.3L170.1 10.3L172 27.2L174 35.2L176 36"/></svg>
  </div>
  <div class="pills"><b>Description</b><span>Versions</span><span>Gallery</span></div>
  <div class="story">${image('g-valley.webp')}<p>Set a lamp down, wait for the evening and see your village light up.</p></div>
</div>`

  const homeSide = () => `
<div class="page" data-page="home">
  <section><h3>Playing as</h3><div class="account">${image('me.png')}<div><b>fernhollow</b><span>Minecraft account</span></div>${icon('down')}</div></section>
  <section><h3>Friends<span class="add">${icon('adduser', 16)}Add</span></h3>
    <span class="field">${icon('search')}Search friends...</span>
    <h4>${icon('down', 16)}Online <span>&ndash; 3</span></h4>
    ${friends.map((name, n) => `<div class="friend"><span>${image(`f${n}.png`)}<i></i></span><div><b>${name}</b>Online</div></div>`).join('')}
    <h4 class="last">${icon('right', 16)}Offline <span>&ndash; 3</span></h4>
  </section>
  <div class="news"><section><h3>News</h3>
    ${news.map(([id, title, text, date]) => `<article>${image(`${id}.webp`)}<b>${title}</b><p>${text}</p><span>${date}</span></article>`).join('')}
  </section></div>
</div>`

  const discoverSide = () => `
<div class="page filters" data-page="discover">
  <h3>Game version</h3>
  <span class="field plate">${icon('search')}Search...</span>
  <div class="versions">${['26.4.1', '26.4', '26.3', '26.2', '26.1.2', '26.1.1', '26.1'].map((v) => `<span>${v}</span>`).join('')}<i>More</i></div>
  <h3>Loader</h3>
  <div class="chips">${['fabric', 'forge', 'neoforge'].map((l) => chip(loaders[l], l, `var(--${l})`)).join('')}<em>10 more</em></div>
  <h3>Environment</h3>
  <div class="chips"><span class="chip"><span>${icon('monitor', 16)}</span>Client</span><span class="chip"><span>${icon('drive', 16)}</span>Server</span></div>
  <hr>
  <h3>Category</h3>
  <div class="chips kinds">${[['Adventure', 'compass'], ['Cursed', 'bug'], ['Decoration', 'house'], ['Economy', 'dollar'], ['Equipment', 'swords'], ['Food', 'carrot'], ['Game Mechanics', 'sliders'], ['Library', 'library'], ['Library', 'library']].map(([name, sign], n) => chip(name, sign, undefined, `data-n="${n}"`)).join('')}<em>11 more</em></div>
  <h3>Depends on</h3>
  <span class="field plate">${icon('search')}Search for a project...</span>
  <hr>
  <h3>Advanced${icon('wide')}</h3>
</div>`

  const link = (sign, text, end = 'external') => `<div class="link">${icon(sign, 16)}${text}${icon(end, 16)}</div>`
  const projectSide = () => `
<div class="page cards" data-page="project">
  <section class="compat"><h2>Compatibility</h2><p>Minecraft: Java Edition</p><div class="tags">${['26.4.x', '26.3', '1.21&ndash;1.21.1', '1.20.1'].map(tag).join('')}</div><p>Platforms</p><div class="tags">${['fabric', 'forge', 'neoforge'].map(tag).join('')}</div><p>Supported environments</p><div class="tags"><span class="tag">${icon('both', 16)}Client and server</span></div></section>
  ${fold('dependencies', `<section><h2>Dependencies</h2>${needs.map(([p, name, kind]) => `<div class="need">${image(`p-${p}.webp`)}<div><b>${name}</b><span>${kind}</span></div></div>`).join('')}<span class="show-graph">${icon('network', 16)}Show graph</span></section>`)}
  <section><h2>Links</h2>${link('issues', 'Report issues')}${link('code', 'View source')}${link('book', 'Visit wiki')}</section>
  <section><h2>Tags</h2><div class="tags loose">${['Decoration', 'Game Mechanics', 'Utility', 'Utility'].map(tag).join('')}</div></section>
  <section><h2>Creators</h2><div class="need who">${image('me.png')}<div><b>fernhollow${icon('crown', 16)}</b><span>Owner</span></div></div><div class="need who">${image('f1.png')}<div><b>pixelwren</b><span>Artist</span></div></div></section>
  <section class="details"><h2>Details</h2><p>${icon('license', 16)}Licensed <a>MIT</a></p><p>${icon('calendar', 16)}Published 22 months ago</p><p>${icon('commit', 16)}Updated 3 days ago</p>${fold('project-cards', `<p>${icon('dollar', 16)}Monetized</p>`)}</section>
  ${fold('project-cards', `<section><h2>In modpacks</h2>${packs.map(([id, name]) => `<div class="pack">${image(`i-${id}.webp`)}${name}</div>`).join('')}</section><section><h2>Tools</h2>${['packwiz', 'Ferium', 'Pakku'].map((n) => link('terminal', `Copy ${n} command`, 'copy')).join('')}${link('filecode', 'Decompile with slicer')}${link('filecode', 'Decompile with modsrc')}${link('code', 'Create embed with Modfolio')}</section>`)}
  ${fold('sidebar-layout', '<div class="edit">Edit cards</div>')}
</div>`

  const over = () => `
<div class="over graph"><div class="shade"></div><div class="sheet"><div class="cap">Dependency graph<span class="key close">${icon('x')}</span></div><div class="stage">${graph()}</div><div class="list"><b>5 dependencies</b>${tree.map(([p, name, kind]) => `<div class="need">${image(`p-${p}.webp`)}<div>${name}<span>${kind}</span></div></div>`).join('')}</div></div></div>
<div class="over search"><div class="shade"></div><div class="sheet"><div class="input">${icon('search')}<span class="typed"></span><i></i><span class="hint">Search projects...</span><span class="clear">${icon('x', 16)}</span></div><div class="types"><b>All</b><span>Modpacks</span><span>Mods</span><span>Resource Packs</span><span>Data Packs</span><span>Shaders</span><span>Servers</span></div>
  <div class="answers"><div><p>Type a name, or a loader, game version, category or project type to filter.</p></div><div>${found.map(([p, name, kind, downloads]) => `<div class="answer">${image(`${p}.webp`)}<div><b>${name}</b><span>${kind}</span></div>${icon('download')}<span>${downloads}</span></div>`).join('')}<div class="answer all">${icon('search')}<b>Search for "lantern" in Mods</b></div></div></div></div></div>
<div class="wins"><span>${icon('minus')}</span><span>${icon('square')}</span><span>${icon('x')}</span></div>`

  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const place = { news: 'home', 'gallery-background': 'project', dependencies: 'project', 'project-cards': 'project', activity: 'project', 'sidebar-layout': 'project', 'quick-actions': 'discover' }
  const focus = { 'hosting-promo': 'left', 'gallery-background': 'main', activity: 'main', 'quick-search': 'over', 'quick-actions': 'main' }
  const reveal = { news: '.news', dependencies: '[data-of="dependencies"]', 'project-cards': '.cards > [data-of="project-cards"]', 'sidebar-layout': '[data-of="sidebar-layout"]' }
  const hiddenByAd = ['news', 'dependencies']
  const word = 'lantern'

  const snowfall = (box) => {
    const canvas = document.createElement('canvas')
    canvas.className = 'snow'
    canvas.width = 2560
    canvas.height = 1600
    box.append(canvas)
    const context = canvas.getContext('2d')
    context.scale(2, 2)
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
      if (!on || !seen) return
      if (still.matches) paint()
      else frame = requestAnimationFrame(step)
    }
    new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      update()
    }).observe(canvas)
    still.addEventListener('change', update)
    return (next) => {
      on = next
      update()
    }
  }

  window.createApp = (element) => {
    const app = document.createElement('div')
    app.className = 'mapp'
    app.setAttribute('aria-hidden', 'true')
    app.innerHTML = `<div class="window">${frame()}<div class="body"><div class="main">${home()}${discover()}${project()}</div><div class="side"><div class="scroll">${homeSide()}${discoverSide()}${projectSide()}</div><i class="fade top"></i><i class="fade"></i><span class="offer">${icon('upgrade', 24)}Upgrade to Modrinth+</span><div class="slot">${image('ad.webp')}</div></div></div>${over()}</div>`
    element.append(app)
    const box = app.firstElementChild
    const find = (selector) => box.querySelector(selector)
    const snow = snowfall(find('.body'))

    const wanted = new Set()
    let page = 'home'
    let theme = 'app'
    let open = null
    let changed = new Set()
    let timers = []

    const draw = () => {
      box.dataset.on = [...wanted].join(' ')
      snow(wanted.has('snow'))
    }
    const state = () => ({ page, theme, features: [...wanted], graph: open === 'graph', search: open === 'search' })
    const tell = () => element.dispatchEvent(new CustomEvent('change', { detail: state() }))
    const later = (work, wait) => timers.push(setTimeout(work, wait))
    const scrollTo = (y) => box.style.setProperty('--scroll', `${-y}px`)
    const stop = () => {
      timers.forEach(clearTimeout)
      timers = []
      delete box.dataset.look
      scrollTo(0)
    }

    const setOpen = (next) => {
      if (open === next) return
      open = next
      box.dataset.open = next ?? ''
      delete box.dataset.typed
      if (next !== 'search') return
      const typed = find('.typed')
      typed.textContent = ''
      const start = still.matches ? 0 : 520
      const pace = still.matches ? 0 : 85
      for (let n = 1; n <= word.length; n++) later(() => {
        box.dataset.typed = n < word.length ? 'part' : 'all'
        typed.textContent = word.slice(0, n)
      }, start + n * pace)
      later(() => (box.dataset.typed = 'found'), start + word.length * pace + (still.matches ? 0 : 260))
    }

    const heightOf = (part, on) => (part.classList.contains('fold') ? (on.includes(part.dataset.of) ? part.firstElementChild.scrollHeight : 0) : part.offsetHeight)
    const lookAt = (feature) => {
      const removing = feature === 'news' ? wanted.has('news') : !wanted.has(feature)
      const parts = [...box.querySelectorAll(`.side .page[data-page="${page}"] > *`)]
      const target = find(`.side .page[data-page="${page}"] ${reveal[feature]}`)
      const on = [...wanted, feature]
      const gap = page === 'home' ? 17 : 0
      const heights = parts.map((part) => heightOf(part, on) + gap)
      const top = heights.slice(0, parts.indexOf(target)).reduce((a, b) => a + b, 0)
      const all = heights.reduce((a, b) => a + b, 0)
      const room = wanted.has('ads') ? 752 : 472
      box.dataset.look = feature
      scrollTo(Math.max(0, Math.min(top - 8, all - room + 40)))
      if (!removing) draw()
      later(() => {
        draw()
        later(() => {
          delete box.dataset.look
          scrollTo(0)
        }, removing ? 480 : 2400)
      }, still.matches ? 0 : 700)
    }

    const show = (next) => {
      if (page === next) return
      stop()
      setOpen(null)
      page = next
      box.dataset.page = next
      tell()
    }

    const settle = () => {
      const only = changed.size === 1 ? [...changed][0] : null
      changed = new Set()
      stop()
      if (only !== 'quick-search') setOpen(null)
      if (only && element.dataset.crop) box.dataset.focus = focus[only] ?? 'right'
      const apply = () => {
        if (reveal[only] && !(hiddenByAd.includes(only) && wanted.has('ads'))) lookAt(only)
        else draw()
      }
      const target = place[only]
      if (target && target !== page) {
        show(target)
        later(apply, still.matches ? 0 : 420)
      } else apply()
      if (only === 'quick-search') setOpen(wanted.has(only) ? 'search' : null)
      tell()
    }

    const paint = (id) => {
      box.dataset.base = light.includes(id) ? 'light' : 'dark'
      const values = themes[id].split(' ')
      colors.forEach((name, n) => box.style.setProperty(`--${name}`, `#${values[n]}`))
    }

    const fit = () => {
      const crop = element.dataset.crop
      app.style.setProperty('--scale', element.clientWidth / (crop ? 400 : 1280))
    }
    const toggle = (what, on) => {
      stop()
      draw()
      if (on && what === 'graph') show('project')
      setOpen(on ? what : open === what ? null : open)
      if (element.dataset.crop) box.dataset.focus = on ? 'over' : 'right'
      tell()
    }
    find('.show-graph').addEventListener('click', () => toggle('graph', true))
    for (const part of box.querySelectorAll('.close, .shade, .clear')) part.addEventListener('click', () => toggle(open, false))

    new ResizeObserver(fit).observe(element)
    fit()
    box.dataset.page = page
    box.dataset.focus = 'right'
    paint(theme)
    draw()

    return {
      set(feature, on) {
        if (wanted.has(feature) === !!on) return
        if (on) wanted.add(feature)
        else wanted.delete(feature)
        if (!changed.size) queueMicrotask(settle)
        changed.add(feature)
      },
      theme(id) {
        if (!themes[id] || id === theme) return
        theme = id
        paint(id)
        tell()
      },
      show(next) {
        show(next)
        draw()
      },
      graph: (on = true) => toggle('graph', on),
      search: (on = true) => toggle('search', on),
      state,
      themes: Object.keys(themes),
    }
  }
}
