"""Apply privacy settings to the generated Capacitor Android demo before Gradle runs."""
from pathlib import Path
from shutil import copyfile
import re
import xml.etree.ElementTree as ET

here = Path(__file__).resolve().parent
main = here.parent / 'android/app/src/main'
# Keep the Capacitor provider scoped to a dedicated private cache directory.
paths = main / 'res/xml/file_paths.xml'
paths.parent.mkdir(parents=True, exist_ok=True)
paths.write_text('<paths><cache-path name="shared" path="smart-router-share/" /></paths>\n')

package = main / 'java/com/muhammedshamaa/smartrouter/demo'
for folder in (here, here.parent / 'network'):
    for source in folder.glob('*.java'):
        copyfile(source, package / source.name)

ns = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', ns)
manifest = main / 'AndroidManifest.xml'
tree = ET.parse(manifest)
root = tree.getroot()
permission = 'android.permission.ACCESS_NETWORK_STATE'
attr = f'{{{ns}}}name'
if not any(tag.get(attr) == permission for tag in root.findall('uses-permission')):
    ET.SubElement(root, 'uses-permission', {attr: permission})
app = tree.find('application')
for name, value in {'allowBackup':'false', 'fullBackupContent':'@xml/backup_rules',
                    'dataExtractionRules':'@xml/data_extraction_rules',
                    'usesCleartextTraffic':'false'}.items():
    app.set(f'{{{ns}}}{name}', value)


def exclude_data(element):
    for domain in ['root', 'file', 'database', 'sharedpref', 'external',
                   'device_root', 'device_file', 'device_database', 'device_sharedpref']:
        ET.SubElement(element, 'exclude', domain=domain, path='.')

xml = main / 'res/xml'
legacy = ET.Element('full-backup-content')
exclude_data(legacy)
ET.ElementTree(legacy).write(xml / 'backup_rules.xml')
current = ET.Element('data-extraction-rules')
for destination in ['cloud-backup', 'device-transfer']:
    exclude_data(ET.SubElement(current, destination))
ET.ElementTree(current).write(xml / 'data_extraction_rules.xml')

# Router reading needs Android 9 (API 28), so do not install on older versions.
variables = here.parent / 'android/variables.gradle'
settings, changed = re.subn(r'minSdkVersion\s*=\s*\d+', 'minSdkVersion = 28', variables.read_text())
if changed != 1:
    raise RuntimeError('Unexpected Android minSdkVersion setting')
variables.write_text(settings)

# Use a separate installation for the experimental HTTP reader, away from existing vaults.
gradle = main.parents[1] / 'build.gradle'
original = 'applicationId "com.muhammedshamaa.smartrouter.demo"'
reader_id = 'applicationId "com.muhammedshamaa.smartrouter.demo.engine97"'
content = gradle.read_text().replace(original, reader_id).replace('applicationId "com.muhammedshamaa.smartrouter.demo.reader"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.reader3"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard5"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard55"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard551"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard552"', reader_id)
content = content.replace('versionCode 1\n', 'versionCode 90007\n').replace('versionName "1.0"', 'versionName "9.0-preview7"')
content = content.replace('.demo.home6"', '.demo.engine97"').replace('versionCode 60001','versionCode 90007').replace('6.0-rc1','9.0-preview7')
content = content.replace('.demo.direct71"', '.demo.engine97"').replace('versionCode 70101','versionCode 90007').replace('7.1-test1','9.0-preview7')
content = content.replace('.demo.direct711"', '.demo.engine97"').replace('versionCode 70102','versionCode 90007').replace('7.1.1-test','9.0-preview7')
content = content.replace('.demo.direct712"', '.demo.engine97"').replace('versionCode 70103','versionCode 90007').replace('7.1.2-test','9.0-preview7')
content = content.replace('.demo.egypt72"', '.demo.engine97"').replace('versionCode 70200','versionCode 90007').replace('7.2-test','9.0-preview7')
if 'com.squareup.okhttp3:okhttp:' not in content:
    content += "\ndependencies { implementation 'com.squareup.okhttp3:okhttp:4.12.0' }\n"
content = content.replace('.demo.multi80"', '.demo.engine97"').replace('versionCode 80001','versionCode 90007').replace('8.0-rc1','9.0-preview7')
content = content.replace('.demo.engine90"', '.demo.engine97"').replace('versionCode 90001','versionCode 90007').replace('9.0-preview1','9.0-preview7')
content = content.replace('.demo.engine92"', '.demo.engine97"').replace('versionCode 90002','versionCode 90007').replace('9.0-preview2','9.0-preview7')
content = content.replace('.demo.engine93"', '.demo.engine97"').replace('versionCode 90003','versionCode 90007').replace('9.0-preview3','9.0-preview7')
content = content.replace('.demo.engine94"', '.demo.engine97"').replace('versionCode 90004','versionCode 90007').replace('9.0-preview4','9.0-preview7')
content = content.replace('.demo.engine95"', '.demo.engine97"').replace('versionCode 90005','versionCode 90007').replace('9.0-preview5','9.0-preview7')
content = content.replace('.demo.engine96"', '.demo.engine97"').replace('versionCode 90006','versionCode 90007').replace('9.0-preview6','9.0-preview7')
if reader_id not in content:
    raise RuntimeError('Unexpected Android application ID')
gradle.write_text(content)
assets = main / 'assets'
assets.mkdir(exist_ok=True)
for script in ('reader.js', 'dashboard.html', 'navigate.js'):
    copyfile(here.parent / 'network' / script, assets / script)
dashboard = assets / 'dashboard.html'
extensions = '\n'.join((here.parent / 'network' / name).read_text() for name in ['usage.js','journal.js'])
dashboard.write_text(dashboard.read_text().replace('// EXTENSIONS',extensions))
activity = 'com.muhammedshamaa.smartrouter.demo.ReaderActivity'
if not any(tag.get(attr) == activity for tag in app.findall('activity')):
    ET.SubElement(app, 'activity', {attr: activity, f'{{{ns}}}exported':'false',
        f'{{{ns}}}process':':reader', f'{{{ns}}}theme':'@android:style/Theme.Material.Light.NoActionBar'})
app.set(f'{{{ns}}}networkSecurityConfig','@xml/router_network')
app.set(f'{{{ns}}}label','Smart Router 9 Preview 7')
(xml / 'router_network.xml').write_text("""<network-security-config>
    <base-config cleartextTrafficPermitted="false"/>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">192.168.1.1</domain>
        <domain includeSubdomains="false">192.168.0.1</domain>
        <domain includeSubdomains="false">192.168.8.1</domain>
        <domain includeSubdomains="false">192.168.100.1</domain>
    </domain-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="false">192.168.88.1</domain>
        <trust-anchors><certificates src="system"/><certificates src="user"/></trust-anchors>
    </domain-config>
</network-security-config>""")

for tag in app.findall('activity'):
    if tag.get(attr, '').endswith('.MainActivity'):
        tag.set(f'{{{ns}}}label', 'Smart Router 9 Preview 7')
tree.write(manifest, encoding='utf-8', xml_declaration=True)

# Instrumentation code is compiled only for the Android test package.
checks = main.parent / 'androidTest/java/com/muhammedshamaa/smartrouter/demo'
checks.mkdir(exist_ok=True, parents=True)
copyfile(here.parent / 'verification/LocalLedgerTest.java', checks / 'LocalLedgerTest.java')

# Keep production signing credentials on the owner's machine, outside the repository.
if 'SMART_ROUTER_KEYSTORE' not in gradle.read_text():
    with gradle.open('a') as build:
        build.write("""
if (System.getenv('SMART_ROUTER_KEYSTORE')) {
    android.signingConfigs.create('owner') {
        storeFile file(System.getenv('SMART_ROUTER_KEYSTORE'))
        storePassword System.getenv('SMART_ROUTER_STORE_PASSWORD')
        keyAlias System.getenv('SMART_ROUTER_KEY_ALIAS')
        keyPassword System.getenv('SMART_ROUTER_KEY_PASSWORD')
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.owner
}
""")
