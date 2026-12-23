// Logika czatu jest wspólna z aplikacją na komputer (../src/lib i ../core), więc Metro musi widzieć też folder wyżej.
const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const root = path.join(__dirname, '..')
const bloub = path.join(root, 'node_modules/@meowsora/bloub')
const config = getDefaultConfig(__dirname)

config.watchFolders = [path.join(root, 'src'), path.join(root, 'core'), bloub]
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === '@meowsora/bloub') return { type: 'sourceFile', filePath: path.join(bloub, 'dist/index.js') }
  // Wspólny kod ma korzystać z Reacta telefonu, nie z drugiej kopii z folderu wyżej.
  const outside = !name.startsWith('.') && !context.originModulePath.startsWith(__dirname + path.sep)
  return context.resolveRequest(outside ? { ...context, originModulePath: __filename } : context, name, platform)
}

module.exports = config
