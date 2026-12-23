# Sanierungskosten

Web-App für die Kosten einer Haussanierung: Rechnungen und Zahlungen je Firma, Eigen- und Fremdkapital,
Auszahlungsaufträge an die Bank, Angebote, Förderung (BAFA, § 35c EStG, KfW 458), Sanierungsfahrplan (iSFP),
offene Punkte, Zeitstrahl und vorformulierte E-Mails.

## Wo liegen die Daten?
**Nur auf dem Gerät**, in der Datenbank des Browsers (IndexedDB). Dieses Repository enthält nur das Programm.
Optional synchronisiert die App alles automatisch über ein eigenes Supabase-Projekt (siehe unten).
Ohne Cloud wird über `Sanierung_Daten.zip` gesichert (alle Daten, Belege und der Gesamtausdruck als PDF),
zum Beispiel in iCloud Drive. Die App fragt beim Öffnen nach dem Datenstand.

Ausnahme: Für die automatische Erkennung wird der jeweilige Beleg an die Claude-API (Anthropic) geschickt.
Dafür ist ein eigener API-Schlüssel nötig. Er bleibt im Browser und ist nicht Teil der Sicherung.
**Den Schlüssel niemals in dieses Repository schreiben.**

## Nutzung auf iPhone und iPad
1. Die Seite in **Safari** öffnen.
2. Teilen › **Zum Home-Bildschirm**. Das schützt auch davor, dass Safari die Daten nach längerer Pause löscht.
3. Die App startet im Vollbild und funktioniert, bis auf die Erkennung, auch offline.

## Aufbau
- `logik.js` Geldfluss, Summen, offene Punkte, Zeitstrahl
- `foerderung.js` Förderregeln (Objekt `REGELN`, mit Stand und Quellen) und Jahresaufteilung
- `scanner.js` Kamera-Scan mit Randerkennung, mehrere Seiten zu einer PDF
- `schaetzung.js` eigene Schätzungen mit Tags
- `cloud.js` automatische Synchronisierung über das eigene Supabase-Projekt
- `ki.js` Belegerkennung · `pdf.js` PDF-Ausgaben · `sicherung.js` Sichern und Laden
- `app.js` Oberfläche · `core.js` Speicher und Hilfen
- `ansicht.js` Belegansicht mit allen PDF-Seiten
- `lib/` pdf-lib und JSZip (MIT-Lizenz), pdf.js (Apache-2.0)

Die Förderrechnung liefert Höchstwerte zur Orientierung und ersetzt keine Beratung.

## Vor dem Hochladen
`python3 werkzeug/version.py` ausführen, damit alle Geräte sofort eine einheitliche Version laden.

## Cloud-Synchronisierung mit Supabase einrichten
Nur für dich: ein Konto, keine Selbstregistrierung, und Regeln in der Datenbank erlauben jedem Konto nur seine eigenen Daten.
iPad und iPhone können gleichzeitig benutzt werden: Jeder Eintrag wird einzeln abgeglichen, Änderungen erscheinen
sofort auf dem anderen Gerät. Wird derselbe Eintrag auf beiden Geräten geändert, gilt die spätere Änderung.

1. Auf supabase.com ein **neues Projekt** anlegen, Name z. B. `Sanierung`, Region **Central EU (Frankfurt)**.
   Das Datenbank-Passwort sicher ablegen, die App braucht es nicht.
2. **SQL Editor › New query**, folgenden Text einfügen und **Run**. Der Text kann gefahrlos mehrmals ausgeführt werden.

```sql
-- Teil 1: privater Speicher für die Belege, jedes Konto nur im eigenen Ordner
insert into storage.buckets (id, name, public, file_size_limit)
values ('sanierung', 'sanierung', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "sanierung lesen" on storage.objects;
drop policy if exists "sanierung anlegen" on storage.objects;
drop policy if exists "sanierung ändern" on storage.objects;
drop policy if exists "sanierung löschen" on storage.objects;
create policy "sanierung lesen" on storage.objects for select to authenticated
  using (bucket_id = 'sanierung' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sanierung anlegen" on storage.objects for insert to authenticated
  with check (bucket_id = 'sanierung' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sanierung ändern" on storage.objects for update to authenticated
  using (bucket_id = 'sanierung' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'sanierung' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sanierung löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'sanierung' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Teil 2: Tabelle mit allen Einträgen (Firmen, Rechnungen, Zahlungen …), je Eintrag eine Zeile
create table if not exists public.eintraege (
  uid       uuid not null default auth.uid() references auth.users on delete cascade,
  coll      text not null,
  id        text not null,
  data      jsonb,
  geloescht boolean not null default false,
  geraet    text,
  nr        bigint not null default 0,
  geaendert timestamptz not null default now(),
  primary key (uid, coll, id)
);
create index if not exists eintraege_uid_nr on public.eintraege (uid, nr);
create sequence if not exists public.eintraege_nr_seq;

-- laufende Nummer je Änderung; ein älterer Stand überschreibt nie einen neueren
create or replace function public.eintraege_vor_speichern() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and coalesce(old.data->>'updatedAt', '') > coalesce(new.data->>'updatedAt', '') then
    return null;
  end if;
  new.nr := nextval('public.eintraege_nr_seq');
  new.geaendert := now();
  return new;
end $$;
drop trigger if exists eintraege_vor_speichern on public.eintraege;
create trigger eintraege_vor_speichern before insert or update on public.eintraege
  for each row execute function public.eintraege_vor_speichern();

alter table public.eintraege enable row level security;
drop policy if exists "eigene eintraege" on public.eintraege;
create policy "eigene eintraege" on public.eintraege for all to authenticated
  using (uid = (select auth.uid())) with check (uid = (select auth.uid()));
grant select, insert, update, delete on public.eintraege to authenticated;
revoke all on public.eintraege from anon;

-- Teil 3: Zwei-Faktor-Anmeldung. Sobald du sie in der App einrichtest, kommt ohne Code niemand mehr an die Daten.
create or replace function public.zwei_faktor_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke all on function public.zwei_faktor_ok() from public, anon;
grant execute on function public.zwei_faktor_ok() to authenticated;
drop policy if exists "zwei faktor" on public.eintraege;
create policy "zwei faktor" on public.eintraege as restrictive for all to authenticated
  using ((select public.zwei_faktor_ok())) with check ((select public.zwei_faktor_ok()));
drop policy if exists "sanierung zwei faktor" on storage.objects;
create policy "sanierung zwei faktor" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'sanierung' or (select public.zwei_faktor_ok()))
  with check (bucket_id <> 'sanierung' or (select public.zwei_faktor_ok()));

-- Live-Benachrichtigung an die anderen Geräte
do $$ begin
  alter publication supabase_realtime add table public.eintraege;
exception when duplicate_object then null;
end $$;
```

   Unten muss **Success. No rows returned** stehen.
3. **Authentication › Users › Add user › Create new user**: deine E-Mail und ein starkes Passwort,
   Haken bei **Auto Confirm User**.
4. **Authentication › Sign In / Providers**: **Allow new users to sign up** ausschalten und speichern.
   Danach kann sich niemand sonst ein Konto anlegen.
5. **Project Settings › API Keys**: den **Publishable key** kopieren (`sb_publishable_…`), dazu unter
   **Data API** bzw. **Connect** die **Project URL** (`https://….supabase.co`). Beide sind nicht geheim.
   Den **Secret key** niemals in die App eintragen.
6. In der App: **Einstellungen › Automatisch in der Cloud sichern › Mit Supabase verbinden**,
   URL, Publishable key, E-Mail und Passwort eintragen. Auf dem zweiten Gerät genauso:
   Ist es noch leer, holt es automatisch alle Daten aus der Cloud. Hat es schon eigene Daten,
   werden beide Stände Eintrag für Eintrag zusammengeführt.

**Zwei-Faktor-Anmeldung (empfohlen):** In der App unter **Einstellungen › Cloud › Zwei-Faktor-Anmeldung › Einrichten**
den QR-Code mit einer Authenticator-App scannen und den Code eingeben. Wir empfehlen **Google Authenticator**
(kostenlos, Anbieter Google LLC; Nachahmer mit Abo meiden):
[App Store (iPhone/iPad)](https://apps.apple.com/de/app/google-authenticator/id388497605) ·
[Google Play (Android)](https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2).
Die QR-Codes dazu liegen in `img/` und werden in der App angezeigt. Danach fragt die App bei jeder neuen Anmeldung nach dem Code, auf dem anderen Gerät einmalig.
Teil 3 des SQL-Texts sorgt dafür, dass die Datenbank ohne Code keine Daten herausgibt.

**Automatische Abmeldung:** Nach einer Stunde ohne Bedienung beendet die App die Sitzung und sperrt sich.
Entsperren mit Passwort und ggf. Code. Die Zeit lässt sich je Gerät unter **Einstellungen › Cloud** ändern
(15 Minuten bis 4 Stunden oder aus). Ohne Cloud-Verbindung gibt es keine Anmeldung und damit keine Sperre.

Hinweise: Projekte im kostenlosen Tarif werden nach einer Woche ohne Nutzung pausiert. Die App meldet dann,
dass Supabase nicht erreichbar ist, im Dashboard genügt **Restore**. Einzelne Belege dürfen höchstens 50 MB groß sein.
In den Einstellungen zeigt **● Live verbunden**, dass Änderungen sofort ankommen. Ohne Live-Verbindung
gleicht die App alle 20 Sekunden und beim Öffnen ab.
