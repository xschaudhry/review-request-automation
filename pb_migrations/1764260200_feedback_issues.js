/// <reference path="../pb_data/types.d.ts" />
// M3: quick-pick problem chips on the private feedback form (S3).
migrate((app) => {
  const c = app.findCollectionByNameOrId("feedback");
  c.fields.add(new SelectField({
    name: "issues",
    maxSelect: 6,
    values: ["late", "price", "quality", "mess", "communication", "other"],
  }));
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId("feedback");
  c.fields.removeByName("issues");
  app.save(c);
});
