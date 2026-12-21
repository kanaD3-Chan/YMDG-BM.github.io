import { navbar } from "vuepress-theme-hope";

export const zhNavbar = navbar([
  "/",
  { text: "新生专区", icon: "mdi:school", link: "/freshman/" },
  "/portfolio/",
  "/ctf/",
  "/articles/",
  "/study/",
  "/slides/",
  "/misc/",
  { text: "友链", icon: "link", link: "/friends/" },
  {
    text: "订阅",
    icon: "rss",
    children: [
      { text: "RSS 源", link: "https://kanade-chan.top/rss.xml", icon: "rss" },
      { text: "Atom 源", link: "https://kanade-chan.top/atom.xml", icon: "atom" },
      { text: "JSON Feed", link: "https://kanade-chan.top/feed.json", icon: "code" },
    ],
  },
]);
