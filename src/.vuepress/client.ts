import { defineClientConfig } from "vuepress/client";

import BgmPlayer from "./components/BgmPlayer.vue";

export default defineClientConfig({
  rootComponents: [BgmPlayer],
});
