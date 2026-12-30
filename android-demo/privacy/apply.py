"""Apply privacy settings to the generated Capacitor Android demo before Gradle runs."""
from pathlib import Path
from shutil import copyfile
import xml.etree.ElementTree as ET

here = Path(__file__).resolve().parent
main = here.parent / 'android/app/src/main'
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

# Use a separate installation for the experimental HTTP reader, away from existing vaults.
gradle = main.parents[1] / 'build.gradle'
original = 'applicationId "com.muhammedshamaa.smartrouter.demo"'
reader_id = 'applicationId "com.muhammedshamaa.smartrouter.demo.dashboard552"'
content = gradle.read_text().replace(original, reader_id).replace('applicationId "com.muhammedshamaa.smartrouter.demo.reader"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.reader3"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard5"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard55"', reader_id)
content = content.replace('applicationId "com.muhammedshamaa.smartrouter.demo.dashboard551"', reader_id)
if reader_id not in content:
    raise RuntimeError('Unexpected Android application ID')
gradle.write_text(content)
assets = main / 'assets'
assets.mkdir(exist_ok=True)
for script in ('reader.js', 'dashboard.html', 'navigate.js'):
    copyfile(here.parent / 'network' / script, assets / script)
activity = 'com.muhammedshamaa.smartrouter.demo.ReaderActivity'
if not any(tag.get(attr) == activity for tag in app.findall('activity')):
    ET.SubElement(app, 'activity', {attr: activity, f'{{{ns}}}exported':'false',
        f'{{{ns}}}process':':reader', f'{{{ns}}}theme':'@android:style/Theme.Material.Light.NoActionBar'})
app.set(f'{{{ns}}}networkSecurityConfig','@xml/router_network')
app.set(f'{{{ns}}}label','Smart Router 5.5.2')
(xml / 'router_network.xml').write_text("""<network-security-config>
    <base-config cleartextTrafficPermitted="false"/>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">192.168.1.1</domain>
    </domain-config>
</network-security-config>""")

for tag in app.findall('activity'):
    if tag.get(attr, '').endswith('.MainActivity'):
        tag.set(f'{{{ns}}}label', 'Smart Router 5.5.2')
tree.write(manifest, encoding='utf-8', xml_declaration=True)
