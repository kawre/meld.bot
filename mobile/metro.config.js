// The chat logic is shared with the desktop app (../src/lib and ../core), so Metro must also see the folder above.
const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const root = path.join(__dirname, '..')
const bloub = path.join(root, 'node_modules/@meowsora/bloub')
const qr = path.join(root, 'node_modules/qr')
const config = getDefaultConfig(__dirname)

config.watchFolders = [path.join(root, 'src'), path.join(root, 'core'), bloub, qr]
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === 'qr') return { type: 'sourceFile', filePath: path.join(qr, 'index.js') }
  if (name === '@meowsora/bloub') return { type: 'sourceFile', filePath: path.join(bloub, 'dist/index.js') }
  // Shared code must use the phone's React, not a second copy from the folder above.
  const outside = !name.startsWith('.') && !context.originModulePath.startsWith(__dirname + path.sep)
  return context.resolveRequest(outside ? { ...context, originModulePath: __filename } : context, name, platform)
}

module.exports = config
