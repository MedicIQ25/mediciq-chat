// Kopfloses Fenster für die Anschlussprüfung: gleiche Aufrufe wie das echte rea/js/rea-fenster.js, aber kein Bildschirm.
window.ReaFenster = (() => {
  let opt = null, r = null; const aufrufe = [];
  return {
    oeffnen(o) { opt = o; aufrufe.push(o); r = ReaKern.neu({ land: o.land, rolle: o.rolle, hilfe: o.hilfe, geraet: o.geraet, fall: o.fall, vorhanden: o.vorhanden }); return { schliessen() {}, get kern() { return r; } }; },
    _aufrufe: aufrufe, _kern: () => r,
    _spiele(w) { ReaKern.autospiel(r, null, w); if (!r.zustand.ende && r.zustand.phase !== 'rosc') r.beenden('uebergabe'); },
    _fertig() { opt.onEnde(r.auswertung(), r); opt.onZurueck(); }
  };
})();
