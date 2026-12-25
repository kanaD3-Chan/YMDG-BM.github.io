import { defineUserConfig } from "vuepress";

import theme from "./theme.js";

export default defineUserConfig({
  base: "/",

  locales: {
    "/": {
      lang: "zh-CN",
      title: "KanaDE Notes",
      description: "KanaDE的个人笔记存储站",
    },
  },

  head: [
    ["meta", { name: "theme-color", content: "#faf9f5" }],
    // 字体由 scripts/sync-fonts.mjs 从 npm 字体包复制到 public/fonts，构建时随站点一起打包
    ["link", { rel: "stylesheet", href: "/fonts/fonts.css" }],
  ],

  theme,

  // Enable it with pwa
  // shouldPrefetch: false,
});
