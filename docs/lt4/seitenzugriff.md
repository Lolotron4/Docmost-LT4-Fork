# Seitenzugriff: Personen, Gruppen, Rollen und @everyone

Seit LT4-Docs v1.33.0 kann man eine Seite mit eigenen Rechten („Nur ausgewählte Personen“) nicht nur
einzelnen Personen und Gruppen geben, sondern auch **Rollen** und **@everyone**.

## So geht's

1. Auf der Seite oben rechts auf das Personen-/Schloss-Symbol klicken („Seitenzugriff“).
2. „Nur ausgewählte Personen“ wählen.
3. Ins Feld „Mitglieder hinzufügen“ klicken. Ohne Tippen erscheinen gleich:
   - **@everyone** – alle, die Zugriff auf den Bereich haben,
   - **Rollen** – die eingebauten Rollen (Besitzer, Administrator, Mitglied) und eigene Rollen
     aus *Einstellungen > Rollen*, jeweils mit Anzahl der Personen,
   - **Gruppen** und **Personen** (Tippen filtert, `@ev` findet @everyone).
4. „Kann bearbeiten“ oder „Kann lesen“ wählen und „Hinzufügen“.


## Wer zählt zu einer Rolle?

- Alle Personen, deren eigene Rolle diese Rolle ist, **und**
- alle Mitglieder von Gruppen, denen diese Rolle zugewiesen ist (Gruppen-Rollen, Seite *Gruppen*).
  Wie bei den Rechten zählt „Besitzer“ über Gruppen nicht.
- Es zählt genau diese Rolle, nicht „diese Rolle und höher“. Wer z. B. Lehrkräfte und Admins
  will, fügt beide Rollen hinzu.
- Ändert sich die Rolle einer Person oder ihre Gruppe, gilt der neue Stand sofort (spätestens nach
  wenigen Sekunden), ohne dass man die Seite anfassen muss.
- Wird eine eigene Rolle gelöscht, verschwinden auch ihre Einträge im Seitenzugriff.

## @everyone

@everyone heißt: jede Person, die den Bereich sehen darf. Praktisch z. B. für
„alle dürfen lesen, nur die Rolle Lehrkraft darf bearbeiten“.

## Wichtig

- Hat jemand mehrere Einträge (z. B. @everyone „Kann lesen“ und Rolle „Kann bearbeiten“), gilt
  das **höhere** Recht.
- Darum wirkt das Sperren bei **Abgaben** (Gruppe von „Bearbeiten“ auf „Lesen“) nicht, wenn
  dieselben Personen über @everyone oder eine Rolle weiter „Kann bearbeiten“ haben. Für Abgabe-Seiten
  @everyone/Rollen nur mit „Kann lesen“ eintragen.
- Unterseiten erben die Einschränkung wie bisher; man braucht Zugriff auf alle eingeschränkten
  Seiten darüber.
- Der Schalter „Gäste geteilter Links“ bleibt unverändert.

## Technik

- Migration `20261210T090000-lt4-page-permission-roles`: Spalte `page_permissions.lt4_role_key`
  (`'*'` = @everyone, sonst Rollenschlüssel `owner`/`admin`/`member` oder UUID einer eigenen Rolle).
  Pro Eintrag genau eins von Person, Gruppe oder Rolle.
- Alle Rechteprüfungen im Kern laufen über `PagePermissionRepo`; dort wird zusätzlich auf
  `'*'`, `users.role` und `lt4_group_roles` geprüft.
- API: `/api/page-permissions/add` nimmt `roleKeys`, `/remove` und `/role` nehmen `roleKey`,
  `/api/page-permissions/roles` liefert die wählbaren Rollen.
