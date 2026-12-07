# Peer-Feedback (gegenseitiges Bewerten)

Lernende bewerten die abgegebenen Antworten anderer: nach Kriterien mit 1–5 Sternen, dazu „Das ist gelungen“ und „Tipp zur Verbesserung“. Auf Wunsch anonym. Die Lehrkraft verteilt die Zuordnungen und sieht alle Bewertungen mit Namen.

Peer-Feedback ist eine Einstellung des [Freitext-Blocks](freitext.md) und funktioniert pro Person und pro Gruppe (dann bewerten sich Gruppen gegenseitig).

## Einschalten

Im Freitext-Block auf den Stift klicken und unter **Peer-Feedback** den Schalter **Lernende bewerten ihre Antworten gegenseitig** einschalten.

| Einstellung | Wirkung |
|---|---|
| Antworten pro Person (bzw. pro Gruppe) | Wie viele fremde Antworten jede/r bewertet (1–5, Standard 2). Jede Antwort bekommt dann gleich viele Bewertungen. |
| Feedback zur eigenen Antwort sichtbar | **Nachdem sie selbst fertig bewertet haben** (Standard), **sofort** oder **nachdem du es freigibst** |
| Anonym | Lernende sehen nicht, wessen Antwort sie bewerten und wer sie bewertet hat (Standard an). Die Lehrkraft sieht die Namen immer. |
| Kriterien | Bis zu 8 Kriterien mit je 1–5 Sternen. Vorgegeben: Inhalt, Verständlichkeit/Gliederung, Sprache. Ohne Kriterien gibt es nur die beiden Textfelder. |

## Ablauf

1. Lernende schreiben ihre Antwort und geben sie ab (wie gewohnt). Danach steht im Block ein Hinweis, dass das Peer-Feedback folgt.
2. Die Lehrkraft öffnet oben im Block das Symbol **Peer-Feedback** und klickt auf **Antworten verteilen**. Alle, die abgegeben haben, bekommen zufällig Antworten anderer zugeteilt (niemand sich selbst, niemand dieselbe Antwort doppelt) und eine Benachrichtigung.
3. Lernende sehen im Block **Peer-Feedback: Bewerte 2 Antworten** mit Knöpfen „Antwort 1“, „Antwort 2“. Im Dialog stehen die Aufgabe, die fremde Antwort, die Sterne je Kriterium und die beiden Textfelder. Der Entwurf wird automatisch gespeichert; **Feedback abgeben** sperrt die Bewertung.
4. Wer Feedback bekommt, erhält eine Benachrichtigung („Du hast Peer-Feedback erhalten“, ohne Namen, wenn anonym). Im Block erscheinen der Durchschnitt je Kriterium und alle Kommentare, je nach Einstellung erst nach den eigenen Bewertungen bzw. nach der Freigabe.

Die bewertete Fassung ist der Stand der Antwort beim Verteilen. Wird eine Antwort danach überarbeitet, sehen die Bewertenden weiter die verteilte Fassung.

## Für die Lehrkraft

Im Dialog **Peer-Feedback**:

- Oben: wie viele abgegeben haben, wie viele Bewertungen fertig sind, wer noch schreibt, und die Einstellungen.
- **Nachzügler zuordnen**: Wer später abgibt, bekommt Antworten zum Bewerten und wird selbst bewertet. Bestehende Zuordnungen bleiben.
- **Neu verteilen**: Zuordnungen, die noch niemand begonnen hat, werden gelöscht und neu ausgelost. Begonnene und abgegebene Bewertungen bleiben.
- **Feedback freigegeben** (nur bei „nachdem du es freigibst“): schaltet das Feedback für alle frei und benachrichtigt sie.
- Reiter **Pro Antwort**: links alle Antworten mit Anzahl und Sterne-Durchschnitt, rechts die Antwort, der Durchschnitt je Kriterium und jede Bewertung mit Namen. Pro Bewertung:
  - Auge: **vor der Person ausblenden** (z. B. unpassender Kommentar), zählt dann nicht mehr im Durchschnitt
  - Pfeil: **wieder öffnen**, damit sie überarbeitet werden kann
  - Papierkorb: Zuordnung samt Bewertung löschen
- Reiter **Pro Bewertende**: wer welche Antworten bewerten soll und wie weit er/sie ist. Über **Zuordnung hinzufügen** lässt sich jemandem von Hand eine weitere Antwort zuteilen (z. B. wenn jemand fehlt).

Beim normalen **Antworten bewerten** steht über dem Feedback-Feld eine Zusammenfassung des Peer-Feedbacks zur gewählten Antwort (aufklappbar mit allen Kommentaren). Peer-Feedback fließt nicht in Punkte oder die Notenübersicht ein.

## Hinweise

- Nur Personen bzw. Gruppen, die einmal abgegeben haben, machen beim Verteilen mit; zum Verteilen braucht es mindestens zwei Abgaben.
- Lernende sehen nie fremde Bewertungen, sondern nur ihre eigenen und das Feedback zur eigenen Antwort. Wer nicht bewerten muss, sieht auch keine fremden Antworten.
- Anonym bedeutet: Die Oberfläche und die Schnittstelle liefern Lernenden keine Namen. An Schreibstil oder Inhalt kann man sich natürlich trotzdem erkennen.
- In der Desktop-/Android-App und ohne Anmeldung gibt es kein Peer-Feedback; die Einstellung bleibt im Block erhalten.
- Technisch: Tabellen `lt4_peer_reviews` (eine Zeile pro Zuordnung, `reviewer_key`/`target_key` wie `scope_key` beim Freitext, Sterne als `ratings` jsonb) und `lt4_peer_review_blocks` (verteilt/freigegeben je Block), Schnittstelle `/api/peer-review/*`, Benachrichtigung `lt4.peer_review`. Einstellungen als Knoten-Attribute `peerEnabled`, `peerCount`, `peerCriteria`, `peerAnonymous`, `peerVisibility`.
