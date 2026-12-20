# Verbindung zur KOOP-DB

Die Anmeldemaske verbindet SVWS-KOOP mit dem SVWS-Server und dem Schema der KOOP-DB.

## Felder

- **Server-URL**: Adresse des SVWS-Servers, z. B. `https://svws-server.example.de`.
- **Schema der KOOP-DB**: siehe unten.
- **Benutzername und Passwort**: Zugangsdaten für die KOOP-DB. Sie bleiben im Arbeitsspeicher und werden nie gespeichert.

## Schema

Sobald eine Server-URL eingetragen ist und der Server antwortet, lädt SVWS-KOOP die Liste der Schemata (ohne Anmeldung, `GET /config/db/schemata`) und zeigt sie als **Auswahlliste** mit Pfeil-Symbol an.

- Deaktivierte Schemata fehlen in der Liste.
- Der letzte Eintrag **„Andere (manuell eingeben) …“** blendet ein Textfeld ein, in das Sie den Schema-Namen selbst eintragen.
- Steht ein vorbelegter Schema-Name nicht in der Liste, wählt die Maske automatisch „Andere …“ und zeigt den Namen im Textfeld.
- Ist der Server nicht erreichbar oder liefert er keine Liste, gibt es nur das **Textfeld**, ohne Fehlermeldung.

## Zuletzt verwendete Verbindung

Nach einer erfolgreichen Anmeldung merkt sich SVWS-KOOP Server-URL und Schema im `localStorage` (Schlüssel `svws-koop.letzte-verbindung`) und belegt die Maske beim nächsten Start damit vor. **Benutzername und Passwort werden nie gespeichert.**

Vorrang bei der Vorbelegung: `.env` (nur Entwicklung, siehe [.env.example](../.env.example)), dann der gespeicherte Wert.

## Hilfe bei Problemen

### Falsches Schema

- Wählen Sie das Schema der KOOP-DB aus der **Auswahlliste**. Ist es nicht aufgeführt, wählen Sie „Andere (manuell eingeben) …“ und tragen den Namen ein.
- Fehlt die Liste ganz, ist der Server (noch) nicht erreichbar oder die URL stimmt nicht. Prüfen Sie die Adresse und geben Sie das Schema von Hand ein.
- Ein deaktiviertes Schema erscheint nicht in der Liste.
