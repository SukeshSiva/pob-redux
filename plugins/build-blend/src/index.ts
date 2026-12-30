import { definePlugin, m } from "$lib/plugin-api";

export default definePlugin({
  id: "build-blend",
  name: () => m.build_blend_name(),
  description: () => m.build_blend_description(),
  author: "SukeshSiva",
  games: ["poe1", "poe2"],
  // Its screens are part of the app itself: see src/lib/hub.
  views: [],
});
