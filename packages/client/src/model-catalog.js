// The namespace moved out of session. Resolve it per call so reconnects
// and legacy Hosts can use the same client without a mandatory new service.
export async function loadModelCatalog(ctx) {
  const models = ctx.get('remote.models')
  if (models) return models.catalog()
  return ctx.remote.session.modelCatalog()
}
