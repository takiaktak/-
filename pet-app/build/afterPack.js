// Windows: ใส่ไอคอนตุ๊กตาและชื่อแอปลงในไฟล์ .exe (ทำด้วย JavaScript ไม่ต้องใช้ Wine)
const fs = require('fs'), path = require('path');
exports.default = async ctx => {
  if (ctx.electronPlatformName !== 'win32') return;
  const ResEdit = await import('resedit'); const { NtExecutable, NtExecutableResource, Resource, Data } = ResEdit.default || ResEdit;
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  const ico = path.join(__dirname, 'icon.ico');
  const ex = NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }), res = NtExecutableResource.from(ex);
  const icon = Data.IconFile.from(fs.readFileSync(ico));
  const groups = Resource.IconGroupEntry.fromEntries(res.entries);
  const gid = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, icon.icons.map(i => i.data));
  const vi = Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) { const v = ctx.packager.appInfo.version.split('.').map(Number);
    vi.setFileVersion(v[0], v[1], v[2], 0, lang); vi.setProductVersion(v[0], v[1], v[2], 0, lang);
    vi.setStringValues({ lang, codepage: 1200 }, { ProductName: 'MooYong', FileDescription: 'หมูหยอง', CompanyName: 'moo-yong', OriginalFilename: 'MooYong.exe', InternalName: 'MooYong' });
    vi.outputToResourceEntries(res.entries); }
  res.outputResource(ex); fs.writeFileSync(exe, Buffer.from(ex.generate()));
  console.log('afterPack: icon + version set on', exe);
};
