// Si esegue prima di "vite build" (vedi package.json). Con VITE_EDITION=public prepara i file statici di ValidRep.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareStaticDir } from './editionBuild.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = prepareStaticDir(root, process.env.VITE_EDITION)
console.log(dir === 'public' ? 'Edizione privata (FitArena): file statici di public/' : `Edizione pubblica (ValidRep): file statici preparati in ${dir}/`)
