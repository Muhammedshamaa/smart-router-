"""Apply privacy settings to the generated Capacitor Android demo before Gradle runs."""
from pathlib import Path
from shutil import copyfile
import xml.etree.ElementTree as ET

here = Path(__file__).resolve().parent
main = here.parent / 'android/app/src/main'
package = main / 'java/com/muhammedshamaa/smartrouter/demo'
for source in here.glob('*.java'):
    copyfile(source, package / source.name)

ns = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', ns)
manifest = main / 'AndroidManifest.xml'
tree = ET.parse(manifest)
app = tree.find('application')
for name, value in {'allowBackup':'false', 'fullBackupContent':'@xml/backup_rules',
                    'dataExtractionRules':'@xml/data_extraction_rules',
                    'usesCleartextTraffic':'false'}.items():
    app.set(f'{{{ns}}}{name}', value)
tree.write(manifest, encoding='utf-8', xml_declaration=True)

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
