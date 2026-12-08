// The data schema on the docs site. Each edition serves it at schema/<format version>/buildguide.schema.json; the $id
// names that path in the stable edition at the root of the site.
import { cpSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SCHEMA } from './markdown.mts'

/** Copies the schema into a built site (postBuild in docusaurus.config.ts) and returns its path there. */
export function serveSchema(outDir: string): string {
  // the schema allows only the format version it describes
  const [version] = JSON.parse(readFileSync(SCHEMA, 'utf8')).properties.formatVersion.enum
  const to = join(outDir, 'schema', String(version), 'buildguide.schema.json')
  cpSync(SCHEMA, to)
  return to
}
