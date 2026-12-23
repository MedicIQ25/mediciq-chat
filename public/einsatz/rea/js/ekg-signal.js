/* medicIQ EKG-Grundkurs – Signal-Erzeugung
 *
 * Erzeugt ein EKG-Signal (Ableitung II, Werte in mV) für die Rhythmen des Kurses. Kein Bild,
 * sondern ein Modell: jeder Herzschlag ist eine Summe aus Glockenkurven (P, Q, R, S, T), dazu
 * kommen fortlaufende Anteile (Flimmer-/Flatterwellen, Kammerflimmern) und Artefakte.
 * Dadurch lassen sich Zeiten exakt messen (Messschieber), Frequenzen frei wählen und dieselbe
 * Aufgabe über den Startwert (seed) jederzeit genau gleich wieder herstellen.
 *
 * Für EKG Erweitert (ekg-erweitert/) kommen Schrittmacher- und Periarrest-Rhythmen sowie ein 12-Kanal-EKG
 * dazu (zwoelf(), Muster in BEFUNDE12). Die Kurven, die es vorher schon gab, bleiben dabei unverändert.
 *
 * Zeitachse in Sekunden. Ein Schlag wird über den Zeitpunkt seiner R-Zacke (r) beschrieben:
 *   QRS-Beginn = r - 0,04 s, P-Mitte = QRS-Beginn - PQ + 0,05 s (P dauert rund 0,10 s),
 *   QT nach Bazett (QTc 0,40 s), T-Gipfel rund 0,09 s vor dem T-Ende.
 */
(function (global) {
    'use strict';

    // Reproduzierbarer Zufall (mulberry32)
    function zufall(seed) {
        var a = (seed >>> 0) || 1;
        return function () {
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function zwischen(rng, a, b) { return a + (b - a) * rng(); }

    function glocke(t, mitte, breite, hoehe) {
        var d = (t - mitte) / breite;
        return (d > 6 || d < -6) ? 0 : hoehe * Math.exp(-0.5 * d * d);
    }
    function glocke2(t, mitte, breiteVor, breiteNach, hoehe) {
        return glocke(t, mitte, t < mitte ? breiteVor : breiteNach, hoehe);
    }

    var QRS_VOR_R = 0.04;          // QRS-Beginn liegt 40 ms vor der R-Zacke
    var P_HALBE_DAUER = 0.05;

    function qtZeit(rr) { return Math.max(0.26, Math.min(0.5, 0.40 * Math.sqrt(rr))); }

    /* ---------- Schlagformen ---------- */

    // Q, R und S in Ableitung II (mV); im 12-Kanal-EKG hat jede Ableitung eigene Werte (s.qrs)
    var QRS_II = [-0.10, 1.15, -0.28];

    // Schmaler Kammerkomplex mit (optional) P-Welle davor
    function schlagNormal(t, s) {
        var qrsBeginn = s.r - QRS_VOR_R;
        var v = 0;
        if (s.p) v += glocke(t, qrsBeginn - s.pq + P_HALBE_DAUER, 0.021, s.pHoehe);
        // PQ-Senkung (Perikarditis): flache Mulde zwischen P-Ende und QRS-Beginn
        if (s.p && s.prSenkung) v += glocke(t, qrsBeginn - (s.pq - 2 * P_HALBE_DAUER) / 2, 0.022, -s.prSenkung);
        var b = s.breite;                      // 1 = normal (ca. 90 ms), > 1 = verbreitert
        var z = s.qrs || QRS_II;
        v += glocke(t, s.r - 0.028 * b, 0.008 * b, z[0] * s.amp);
        v += glocke(t, s.r, 0.0105 * b, z[1] * s.amp);
        v += glocke(t, s.r + 0.03 * b, 0.011 * b, z[2] * s.amp);
        // späte Zacke am QRS-Ende (Rechtsschenkelblock: R' in V1, breite S-Zacke in I und V6)
        if (s.rStrich) v += glocke(t, s.r + 0.062 * b, 0.012 * b, s.rStrich * s.amp);
        var qtEnde = qrsBeginn + qtZeit(s.rr) + (b - 1) * 0.04;
        var tGipfel = qtEnde - 0.09;
        // Osborn-/J-Welle (Hypothermie): Buckel direkt nach dem QRS
        if (s.jWelle) v += glocke(t, s.r + 0.05 * b, 0.014, s.jWelle);
        // muldenförmige ST-Senkung (Digitalis)
        if (s.mulde) v += glocke(t, (s.r + 0.05 * b + tGipfel) / 2, 0.055, -s.mulde);
        if (s.st) {
            // ST-Hebung: Anhebung ab dem J-Punkt, die ohne Senke in die (höhere) T-Welle übergeht
            // und mit deren absteigendem Schenkel wieder zur Grundlinie zurückkehrt. Negativ: ST-Senkung.
            // stForm 'aufsteigend' (de Winter): Senkung am J-Punkt, die bis zum T-Gipfel ansteigt.
            var j = s.r + 0.045 * b;
            var hebung;
            if (t < j) hebung = glocke(t, j, 0.012, 1);
            else if (s.stForm === 'aufsteigend') hebung = t <= tGipfel ? 1 - (t - j) / (tGipfel - j) : 0;
            else hebung = t <= tGipfel ? 1 : glocke(t, tGipfel, 0.045, 1);
            v += s.st * hebung;
        }
        var tf = s.tSpitz || 1;                // < 1: schmale, spitze T-Welle (Hyperkaliämie)
        v += glocke2(t, tGipfel, 0.058 * tf, 0.04 * tf, s.tHoehe);
        // zweiter, gegensinniger Teil einer biphasischen T-Welle
        if (s.tNach) v += glocke(t, tGipfel + 0.075 * tf, 0.035 * tf, s.tNach);
        return v;
    }

    // Breiter, deformierter Kammerkomplex ohne P (Extrasystole, Ersatzrhythmus, Schrittmacher)
    function schlagBreit(t, s) {
        var v = 0;
        v += glocke(t, s.r - 0.02, 0.028, 0.35 * s.amp);
        v += glocke(t, s.r + 0.02, 0.03, 1.05 * s.amp);
        v += glocke(t, s.r + 0.085, 0.03, -0.42 * s.amp);
        var tGipfel = s.r - QRS_VOR_R + qtZeit(s.rr) + 0.05 - 0.1;
        v += glocke2(t, tGipfel, 0.07, 0.06, -0.38 * s.amp);   // T gegensinnig zum QRS
        return v;
    }

    // Kammertachykardie: breite, gleichförmige Komplexe, T verschmilzt mit dem QRS
    function schlagVT(t, s) {
        var v = 0;
        v += glocke(t, s.r, 0.034, 1.25 * s.amp);
        v += glocke(t, s.r + 0.1, 0.045, -0.75 * s.amp);
        return v;
    }

    function blockiertesP(t, e) { return glocke(t, e.t, 0.021, e.pHoehe); }

    /* ---------- Rhythmen ----------
     * Jeder Planer füllt eine Ereignisliste für [0, dauer] und liefert optional einen
     * fortlaufenden Anteil. Ereignisse: {art:'n'|'b'|'vt'|'p', zeit, ...}
     */
    function schlag(r, rr, extra) {
        var s = { art: 'n', zeit: r, r: r, rr: rr, p: true, pq: 0.16, pHoehe: 0.14, breite: 1, amp: 1, tHoehe: 0.3, st: 0 };
        for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) s[k] = extra[k];
        if (s.art !== 'n') s.p = false;
        s.zeit = s.r;
        return s;
    }

    function planSinus(rng, dauer, hf, extra, schwankung, ersterR) {
        var ev = [], rr0 = 60 / hf;
        var t = ersterR != null ? ersterR : zwischen(rng, -rr0, 0);
        while (t < dauer + 1) {
            var rr = rr0 * (1 + (rng() - 0.5) * (schwankung || 0.03));
            ev.push(schlag(t, rr, extra));
            t += rr;
        }
        return ev;
    }

    var RHYTHMEN = {
        sinus: {
            name: 'Sinusrhythmus', hf: [62, 92],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: o.pq || zwischen(rng, 0.13, 0.18) }, o.schwankung, o.ersterR) }; }
        },
        // Ersatzrhythmen (Kapitel 1): Ausfall des Sinusknotens bzw. fehlende Überleitung
        ersatzAV: {
            name: 'AV-Ersatzrhythmus', hf: [42, 54],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { p: false }, 0.01, o.ersterR) }; }
        },
        ersatzKammer: {
            name: 'Kammerersatzrhythmus', hf: [26, 36],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { art: 'b', amp: 0.95 }, 0.01, o.ersterR) }; }
        },
        sinusbrady: {
            name: 'Sinusbradykardie', hf: [38, 54],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: zwischen(rng, 0.15, 0.19) }) }; }
        },
        sinustachy: {
            name: 'Sinustachykardie', hf: [108, 140],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: 0.13, tHoehe: 0.26 }, 0.015) }; }
        },
        svt: {
            name: 'Supraventrikuläre Tachykardie (SVT)', hf: [165, 200],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { p: false, tHoehe: 0.22 }, 0.004) }; }
        },
        vhf: {
            name: 'Vorhofflimmern (absolute Arrhythmie)', hf: [85, 125],
            plan: function (rng, d, o) {
                var ev = [], mittel = 60 / o.hf, t = zwischen(rng, -0.8, 0);
                while (t < d + 1) {
                    var rr = mittel * zwischen(rng, 0.55, 1.45);
                    ev.push(schlag(t, rr, { p: false }));
                    t += rr;
                }
                var wellen = [];
                for (var i = 0; i < 4; i++) wellen.push({ f: zwischen(rng, 5.2, 8.5), ph: zwischen(rng, 0, 6.28), a: zwischen(rng, 0.018, 0.034) });
                return {
                    ev: ev,
                    fort: function (t) {
                        var v = 0;
                        for (var i = 0; i < wellen.length; i++) v += wellen[i].a * Math.sin(6.2832 * wellen[i].f * t + wellen[i].ph);
                        return v * (0.75 + 0.25 * Math.sin(6.2832 * 0.37 * t));
                    }
                };
            }
        },
        flattern: {
            // Flatterwellen 300/min, hier 4:1 übergeleitet (gut erkennbar); typisch ist auch 2:1 (HF ~150)
            name: 'Vorhofflattern', hf: [75, 75],
            plan: function (rng, d, o) {
                var periode = 0.2, verh = o.ueberleitung || 4, ev = [];
                var start = zwischen(rng, 0, periode);
                for (var t = start + periode * 0.55 - periode * verh; t < d + 1; t += periode * verh) ev.push(schlag(t, periode * verh, { p: false, tHoehe: 0.12 }));
                return {
                    ev: ev,
                    fort: function (t) {
                        var ph = ((t - start) / periode) % 1; if (ph < 0) ph += 1;
                        // "Sägezahn" in II: langsamer Abfall, steiler Wiederanstieg
                        var v = ph < 0.72 ? -ph / 0.72 : -1 + (ph - 0.72) / 0.28;
                        return 0.12 + 0.24 * v;
                    }
                };
            }
        },
        avb1: {
            name: 'AV-Block I°', hf: [58, 80],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: zwischen(rng, 0.28, 0.34) }) }; }
        },
        wenckebach: {
            name: 'AV-Block II° Typ 1 (Wenckebach, Mobitz I)', hf: [60, 70],
            plan: function (rng, d, o) {
                var pp = 60 / (o.vorhof || 84), folge = [0.18, 0.27, 0.34], ev = [], i = Math.floor(zwischen(rng, 0, 4));
                var t = zwischen(rng, -pp, 0);
                for (; t < d + 1; t += pp, i++) {
                    var stelle = i % (folge.length + 1);
                    if (stelle === folge.length) ev.push({ art: 'p', zeit: t, t: t, pHoehe: 0.14 });
                    else ev.push(schlag(t + folge[stelle] - 0.01, pp, { pq: folge[stelle] }));
                }
                return { ev: ev };
            }
        },
        mobitz: {
            name: 'AV-Block II° Typ 2 (Mobitz II)', hf: [50, 60],
            plan: function (rng, d, o) {
                var pp = 60 / (o.vorhof || 84), ev = [], i = Math.floor(zwischen(rng, 0, 3));
                var t = zwischen(rng, -pp, 0);
                for (; t < d + 1; t += pp, i++) {
                    if (i % 3 === 2) ev.push({ art: 'p', zeit: t, t: t, pHoehe: 0.14 });
                    else ev.push(schlag(t + 0.17, pp, { pq: 0.18, breite: 1.3 }));
                }
                return { ev: ev };
            }
        },
        avb3: {
            name: 'AV-Block III° (totaler AV-Block)', hf: [30, 42],
            plan: function (rng, d, o) {
                var pp = 60 / zwischen(rng, 78, 92), rr = 60 / o.hf, ev = [];
                for (var t = zwischen(rng, -pp, 0); t < d + 1; t += pp) ev.push({ art: 'p', zeit: t, t: t, pHoehe: 0.14 });
                for (var r = zwischen(rng, -rr * 0.6, rr * 0.4); r < d + 1; r += rr * (1 + (rng() - 0.5) * 0.02)) ev.push(schlag(r, rr, { art: 'b', amp: 0.95 }));
                ev.sort(function (a, b) { return a.zeit - b.zeit; });
                return { ev: ev };
            }
        },
        ves: {
            name: 'Sinusrhythmus mit ventrikulären Extrasystolen (VES)', hf: [68, 84],
            plan: function (rng, d, o) {
                var rr0 = 60 / o.hf, ev = [], jede = o.jede || 4, n = Math.floor(zwischen(rng, 0, jede));
                var t = zwischen(rng, -rr0, 0);
                while (t < d + 1) {
                    n++;
                    if (n % jede === 0) {
                        var kopplung = rr0 * 0.55;
                        ev.push(schlag(t - rr0 + kopplung, kopplung, { art: 'b', amp: 1.2 }));
                        // Kompensatorische Pause: der nächste Sinusschlag kommt im alten Takt
                        t += rr0;
                        continue;
                    }
                    ev.push(schlag(t, rr0, { pq: 0.16 }));
                    t += rr0 * (1 + (rng() - 0.5) * 0.02);
                }
                return { ev: ev };
            }
        },
        vt: {
            name: 'Ventrikuläre Tachykardie (VT)', hf: [160, 200],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [];
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr * (1 + (rng() - 0.5) * 0.01)) ev.push(schlag(t, rr, { art: 'vt', amp: zwischen(rng, 0.95, 1.05) }));
                return { ev: ev };
            }
        },
        kammerflimmern: {
            name: 'Kammerflimmern (VF)', hf: [0, 0],
            plan: function (rng, d, o) {
                var wellen = [], grob = o.fein ? 0.35 : 1;
                for (var i = 0; i < 5; i++) wellen.push({ f: zwischen(rng, 3.4, 7.2), ph: zwischen(rng, 0, 6.28), a: zwischen(rng, 0.12, 0.26) * grob, m: zwischen(rng, 0.15, 0.5) });
                return {
                    ev: [],
                    fort: function (t) {
                        var v = 0;
                        for (var i = 0; i < wellen.length; i++) {
                            var w = wellen[i];
                            v += w.a * (0.55 + 0.45 * Math.sin(6.2832 * w.m * t + w.ph)) * Math.sin(6.2832 * w.f * t + w.ph * 1.7);
                        }
                        return v;
                    }
                };
            }
        },
        asystolie: {
            name: 'Asystolie', hf: [0, 0],
            plan: function (rng) {
                var ph = zwischen(rng, 0, 6.28);
                return { ev: [], fort: function (t) { return 0.03 * Math.sin(6.2832 * 0.18 * t + ph) + 0.012 * Math.sin(6.2832 * 0.53 * t); } };
            }
        },
        stemi: {
            name: 'Sinusrhythmus mit ST-Hebung (STEMI)', hf: [72, 98],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: 0.15, st: 0.32, tHoehe: 0.42 }) }; }
        },
        schrittmacher: {
            name: 'Schrittmacher-Rhythmus (Kammerstimulation)', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [];
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr) {
                    ev.push(schlag(t, rr, { art: 'b', amp: 1.05 }));
                    spikes.push(t - 0.07);
                }
                return { ev: ev, spikes: spikes };
            }
        },

        /* ---------- Aufbaukurs: Schrittmacher ---------- */
        smVorhof: {
            // AAI: Spike vor der P-Welle, danach normale Überleitung mit schmalem QRS
            name: 'Schrittmacher: Vorhofstimulation (AAI)', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [];
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr) {
                    var e = schlag(t, rr, { pq: 0.2, pHoehe: 0.12 });
                    ev.push(e);
                    spikes.push(t - QRS_VOR_R - e.pq - 0.005);
                }
                return { ev: ev, spikes: spikes };
            }
        },
        smZweikammer: {
            // DDD: Vorhofspike mit P-Welle, nach der AV-Zeit Kammerspike mit breitem QRS
            name: 'Schrittmacher: Zweikammerstimulation (DDD)', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [];
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr) {
                    var vSpike = t - 0.07, aSpike = vSpike - 0.16;
                    ev.push({ art: 'p', zeit: aSpike + 0.05, t: aSpike + 0.05, pHoehe: 0.1 });
                    ev.push(schlag(t, rr, { art: 'b', amp: 1.05 }));
                    spikes.push(aSpike, vSpike);
                }
                return { ev: ev, spikes: spikes };
            }
        },
        smDemand: {
            // VVI im Bedarfsmodus: Eigenschläge hemmen den Schrittmacher, erst nach einer Pause
            // (Interventionsfrequenz, hier 60/min) stimuliert er – immer abwechselnd drei und drei
            name: 'Schrittmacher im Bedarfsmodus (VVI, Demand)', hf: [60, 60],
            plan: function (rng, d, o) {
                var grenze = 60 / o.hf, ev = [], spikes = [], n = Math.floor(zwischen(rng, 0, 6));
                var t = zwischen(rng, -1, 0);
                while (t < d + 1) {
                    var stimuliert = (n++ % 6) >= 3;
                    if (stimuliert) { ev.push(schlag(t, grenze, { art: 'b', amp: 1.05 })); spikes.push(t - 0.07); }
                    else ev.push(schlag(t, 0.86, { pq: 0.16 }));
                    t += (n % 6) >= 3 ? grenze + (stimuliert ? 0 : 0.07) : 0.86 * (1 + (rng() - 0.5) * 0.03);
                }
                return { ev: ev, spikes: spikes };
            }
        },
        smCaptureVerlust: {
            // Exit-Block: jeder 3. Spike bleibt ohne Kammerantwort, der Patient hat keinen Eigenrhythmus
            name: 'Schrittmacher mit Stimulationsverlust (Loss of Capture)', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [], i = Math.floor(zwischen(rng, 0, 3));
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr, i++) {
                    spikes.push(t - 0.07);
                    if (i % 3 !== 2) ev.push(schlag(t, rr, { art: 'b', amp: 1.05 }));
                }
                return { ev: ev, spikes: spikes };
            }
        },
        smSensingVerlust: {
            // Undersensing: Der Schrittmacher "sieht" den Eigenrhythmus nicht und stimuliert starr
            // mit 60/min. Spikes fallen in QRS oder T; außerhalb der Refraktärzeit lösen sie einen Schlag aus.
            name: 'Schrittmacher mit Wahrnehmungsstörung (Undersensing)', hf: [60, 60],
            plan: function (rng, d, o) {
                var ev = planSinus(rng, d, o.eigen || 76, { pq: 0.16 }, 0.02), spikes = [], pp = 60 / o.hf;
                for (var s = zwischen(rng, -pp, 0); s < d + 1; s += pp) {
                    spikes.push(s);
                    var frei = true;
                    for (var i = 0; i < ev.length; i++) if (ev[i].art !== 'p' && ev[i].r > s - 0.4 && ev[i].r < s + 0.06) frei = false;
                    if (!frei) continue;
                    ev.push(schlag(s + 0.07, pp, { art: 'b', amp: 1.1 }));
                    // Eigenschläge kurz danach treffen auf eine refraktäre Kammer: nur die P-Welle bleibt
                    for (var j = 0; j < ev.length; j++) {
                        var e = ev[j];
                        if (e.art === 'n' && e.r > s + 0.06 && e.r < s + 0.4) ev[j] = { art: 'p', zeit: e.r - QRS_VOR_R - e.pq + P_HALBE_DAUER, t: e.r - QRS_VOR_R - e.pq + P_HALBE_DAUER, pHoehe: e.pHoehe };
                    }
                }
                return { ev: ev, spikes: spikes };
            }
        },
        smOversensing: {
            // Oversensing: Muskelpotenziale werden als Eigenschläge gedeutet, der Schrittmacher
            // hält inne – eine Pause ohne Spikes, während der Störung
            name: 'Schrittmacher mit Pause durch Oversensing', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [];
                var ab = zwischen(rng, 1.1, 2.0), bis = ab + zwischen(rng, 2.5, 3.0);
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr) {
                    if (t > ab && t < bis) continue;
                    ev.push(schlag(t, rr, { art: 'b', amp: 1.05 }));
                    spikes.push(t - 0.07);
                }
                var zittern = [];
                for (var i = 0; i < 6; i++) zittern.push({ f: zwischen(rng, 22, 48), ph: zwischen(rng, 0, 6.28), a: zwischen(rng, 0.02, 0.04) });
                return {
                    ev: ev, spikes: spikes,
                    fort: function (t) {
                        if (t < ab - 0.4 || t > bis - 0.2) return 0;
                        var v = 0;
                        for (var i = 0; i < zittern.length; i++) v += zittern[i].a * Math.sin(6.2832 * zittern[i].f * t + zittern[i].ph);
                        return v;
                    }
                };
            }
        },
        tcp: {
            // Transkutane Stimulation mit 70/min über einem AV-Block III°. opt.capture: true (jeder Spike
            // beantwortet), 'teilweise' (jeder zweite) oder false (kein Spike). Nach jedem Spike ein
            // großes Stimulationsartefakt, das einen Kammerkomplex vortäuschen kann.
            name: 'Externe Stimulation (transkutan)', hf: [70, 70],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], spikes = [], i = 0;
                var cap = o.capture === undefined ? true : o.capture;
                for (var s = zwischen(rng, -rr, 0); s < d + 1; s += rr, i++) {
                    spikes.push(s);
                    if (cap === true || (cap === 'teilweise' && i % 2 === 0)) ev.push(schlag(s + 0.09, rr, { art: 'b', amp: 1.35 }));
                }
                if (cap !== true) {
                    var pp = 60 / zwischen(rng, 78, 90), er = 60 / (o.eigen || 32);
                    for (var t = zwischen(rng, -pp, 0); t < d + 1; t += pp) ev.push({ art: 'p', zeit: t, t: t, pHoehe: 0.14 });
                    for (var r = zwischen(rng, -er * 0.5, er * 0.5); r < d + 1; r += er) {
                        var belegt = false;
                        for (var k = 0; k < ev.length; k++) if (ev[k].art === 'b' && Math.abs(ev[k].r - r) < 0.5) belegt = true;
                        if (!belegt) ev.push(schlag(r, er, { art: 'b', amp: 0.95 }));
                    }
                }
                return {
                    ev: ev, spikes: spikes,
                    fort: function (t) {
                        // letzter Spike vor t (Spikes sind aufsteigend sortiert)
                        var lo = 0, hi = spikes.length;
                        while (lo < hi) { var m = (lo + hi) >> 1; if (spikes[m] <= t) lo = m + 1; else hi = m; }
                        var dt = lo ? t - spikes[lo - 1] : 1;
                        return dt < 0.25 ? -0.42 * Math.exp(-dt / 0.03) * (1 - Math.exp(-dt / 0.004)) : 0;
                    }
                };
            }
        },

        /* ---------- Aufbaukurs: periarrestale Rhythmen ---------- */
        torsade: {
            name: 'Torsade de pointes (polymorphe VT)', hf: [200, 240],
            plan: function (rng, d, o) {
                var rr = 60 / o.hf, ev = [], ph = zwischen(rng, 0, 6.28), periode = zwischen(rng, 2.8, 3.4);
                for (var t = zwischen(rng, -rr, 0); t < d + 1; t += rr * (1 + (rng() - 0.5) * 0.08)) {
                    var huelle = Math.sin(6.2832 * t / periode + ph);
                    // Die Spitzen "drehen" sich um die Grundlinie: Höhe und Richtung wechseln wellenförmig
                    ev.push(schlag(t, rr, { art: 'vt', amp: (0.1 + 0.75 * Math.abs(huelle)) * (huelle < 0 ? -1 : 1) }));
                }
                return { ev: ev };
            }
        },
        vhfBreit: {
            name: 'Vorhofflimmern mit Schenkelblock (breit, unregelmäßig)', hf: [110, 150],
            plan: function (rng, d, o) {
                // Zeitpunkte wie beim Vorhofflimmern, die Kammerkomplexe aber breit wie beim Schenkelblock
                var p = RHYTHMEN.vhf.plan(rng, d, o);
                p.ev = p.ev.map(function (e) { return schlag(e.r, e.rr, { art: 'b', amp: 0.9 }); });
                return p;
            }
        },
        schenkelblock: {
            // Sinusrhythmus, aber breiter QRS: ein Tawara-Schenkel leitet nicht (P-Welle vor jedem Komplex)
            name: 'Sinusrhythmus mit Schenkelblock', hf: [62, 88],
            plan: function (rng, d, o) { return { ev: planSinus(rng, d, o.hf, { pq: zwischen(rng, 0.14, 0.18), breite: 1.45, rStrich: 0.55, tHoehe: -0.2 }) }; }
        },
        sinusarrest: {
            // Sinusrhythmus mit einer Pause über 3 s (Asystoliegefahr), danach geht es weiter
            name: 'Sinusarrest mit Pause über 3 s', hf: [56, 68],
            plan: function (rng, d, o) {
                var rr0 = 60 / o.hf, ev = [], t = zwischen(rng, -rr0, 0), pauseNach = zwischen(rng, 0.4, 1.0), pause = zwischen(rng, 3.2, 3.6), fertig = false;
                while (t < d + 1) {
                    var rr = rr0 * (1 + (rng() - 0.5) * 0.03);
                    ev.push(schlag(t, rr, { pq: 0.17 }));
                    if (!fertig && t >= pauseNach) { t += pause; fertig = true; } else t += rr;
                }
                return { ev: ev };
            }
        }
    };

    /* ---------- Formen ----------
     * Abwandlungen der Kammerkomplexe für bestimmte Krankheitsbilder (in Ableitung II), unabhängig
     * vom Rhythmus. Werte überschreiben die Schlag-Eigenschaften der Normalschläge; amp wirkt auch
     * auf breite Komplexe, alternans wechselt die Höhe von Schlag zu Schlag.
     * name ergänzt den Rhythmusnamen: "Sinusbradykardie mit <name>".
     */
    var FORMEN = {
        stemi: { name: 'ST-Hebung', st: 0.32, tHoehe: 0.42 },
        hyperkaliaemie: { name: 'spitzen T-Wellen und breitem QRS (Hyperkaliämie)', pHoehe: 0.05, breite: 1.45, tHoehe: 0.72, tSpitz: 0.45 },
        hypothermie: { name: 'Osborn-Wellen (Hypothermie)', jWelle: 0.24 },
        digitalis: { name: 'muldenförmigen ST-Senkungen (Digitalis)', mulde: 0.14, tHoehe: 0.12 },
        tamponade: { name: 'Niedervoltage und elektrischem Alternans', amp: 0.38, pHoehe: 0.06, tHoehe: 0.11, alternans: 0.3 },
        breit: { name: 'verbreitertem QRS-Komplex', breite: 1.6, tHoehe: 0.22 }
    };
    function formAnwenden(e, form, nr) {
        var f = typeof form === 'string' ? FORMEN[form] : form;
        if (!f || e.art === 'p') return e;
        for (var k in f) {
            if (!Object.prototype.hasOwnProperty.call(f, k) || k === 'name' || k === 'alternans') continue;
            if (e.art !== 'n' && k !== 'amp') continue;
            e[k] = k === 'amp' ? e.amp * f.amp : f[k];
        }
        if (f.alternans && nr % 2) e.amp *= (1 - f.alternans);
        return e;
    }

    /* ---------- 12-Kanal-EKG ----------
     * Jede Ableitung bekommt eigene Höhen für Q, R, S, P und T. Die Extremitätenableitungen werden
     * aus I und II errechnet (Einthoven/Goldberger): III = II − I, aVR = −(I + II)/2,
     * aVL = I − II/2, aVF = II − I/2 – so passen auch ST-Hebungen und ihre Spiegelbilder zusammen.
     * breit: Faktor für breite Komplexe (VT, Schrittmacher), fort: Faktor für Flimmer-/Flatterwellen.
     */
    var ABLEITUNGEN = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
    var EIGENE = ['I', 'II', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
    var NORMAL12 = {
        I: { q: -0.06, r: 0.72, s: -0.12, p: 0.08, t: 0.22, breit: 0.55, fort: 0.3 },
        II: { q: -0.10, r: 1.15, s: -0.28, p: 0.14, t: 0.30, breit: 1, fort: 1 },
        V1: { q: 0, r: 0.22, s: -0.95, p: 0.06, t: 0.06, breit: -1.0, fort: 0.8 },
        V2: { q: 0, r: 0.38, s: -1.40, p: 0.08, t: 0.45, breit: -1.1, fort: 0.5 },
        V3: { q: 0, r: 0.72, s: -0.85, p: 0.08, t: 0.45, breit: -0.5, fort: 0.35 },
        V4: { q: -0.03, r: 1.30, s: -0.42, p: 0.08, t: 0.40, breit: 0.45, fort: 0.3 },
        V5: { q: -0.08, r: 1.30, s: -0.20, p: 0.08, t: 0.32, breit: 0.9, fort: 0.25 },
        V6: { q: -0.08, r: 1.02, s: -0.10, p: 0.07, t: 0.25, breit: 1.0, fort: 0.2 }
    };
    var ZAHLEN = ['q', 'r', 's', 'p', 't', 'st', 'tNach', 'prSenkung', 'breit', 'fort', 'rStrich'];
    var MERKMALE = ['stForm', 'tSpitz', 'breite'];
    /* Befunde: Abweichungen vom Normal-EKG für I, II und V1–V6 (Zahlen in mV, 0,1 mV = 1 mm).
     * alle: Merkmale für jede Ableitung (z. B. breiter QRS beim Linksschenkelblock). */
    var BEFUNDE12 = {
        normal: { name: 'Normales 12-Kanal-EKG' },
        inferior: {
            name: 'Hinterwandinfarkt (inferior)',
            I: { st: -0.08, t: -0.12 }, II: { st: 0.22, t: 0.18 }
        },
        anterior: {
            name: 'Vorderwandinfarkt (anteroseptal)',
            I: { st: 0.04 }, II: { st: -0.04, t: -0.05 },
            V1: { st: 0.18, t: 0.15 }, V2: { st: 0.38, t: 0.35 }, V3: { st: 0.40, t: 0.35 }, V4: { st: 0.28, t: 0.25 }, V5: { st: 0.06 }
        },
        lateral: {
            name: 'Seitenwandinfarkt (lateral)',
            I: { st: 0.16, t: 0.12 }, II: { st: -0.02, t: -0.02 },
            V5: { st: 0.2, t: 0.15 }, V6: { st: 0.18, t: 0.12 }
        },
        anterolateral: {
            name: 'Vorderwand- und Seitenwandinfarkt (anterolateral)',
            I: { st: 0.12, t: 0.1 }, II: { st: -0.03 },
            V1: { st: 0.15, t: 0.1 }, V2: { st: 0.35, t: 0.3 }, V3: { st: 0.4, t: 0.35 }, V4: { st: 0.35, t: 0.3 }, V5: { st: 0.25, t: 0.2 }, V6: { st: 0.15, t: 0.1 }
        },
        posterior: {
            name: 'Strikt posteriorer Infarkt',
            V1: { st: -0.18, r: 0.3, s: 0.4, t: 0.12 }, V2: { st: -0.28, r: 0.55, s: 0.65, t: 0.1 }, V3: { st: -0.24, r: 0.3, s: 0.3 }, V4: { st: -0.1 }
        },
        hauptstamm: {
            name: 'ST-Hebung in aVR mit ausgedehnten ST-Senkungen',
            I: { st: -0.14, t: -0.08 }, II: { st: -0.2, t: -0.12 },
            V1: { st: 0.08 }, V2: { st: -0.12 }, V3: { st: -0.2, t: -0.12 }, V4: { st: -0.26, t: -0.18 }, V5: { st: -0.26, t: -0.15 }, V6: { st: -0.2, t: -0.12 }
        },
        dewinter: {
            name: 'De-Winter-T-Wellen',
            I: { st: -0.05 }, II: { st: -0.08 },
            V1: { st: 0.04 },
            V2: { st: -0.15, t: 0.55, stForm: 'aufsteigend' }, V3: { st: -0.2, t: 0.6, stForm: 'aufsteigend' },
            V4: { st: -0.2, t: 0.55, stForm: 'aufsteigend' }, V5: { st: -0.12, t: 0.35, stForm: 'aufsteigend' }, V6: { st: -0.08, t: 0.2, stForm: 'aufsteigend' }
        },
        wellens: {
            name: 'Wellens-Muster',
            V1: { t: -0.2 }, V2: { t: -0.95 }, V3: { t: -0.85 }, V4: { t: -0.6 }, V5: { t: -0.25 }
        },
        hyperakut: {
            name: 'Hyperakute T-Wellen',
            V2: { t: 0.4, tSpitz: 1.15 }, V3: { t: 0.45, tSpitz: 1.15 }, V4: { t: 0.4, tSpitz: 1.15 }
        },
        perikarditis: {
            name: 'Perikarditis',
            I: { st: 0.12, prSenkung: 0.04 }, II: { st: 0.15, prSenkung: 0.06 },
            V1: { st: 0.02 }, V2: { st: 0.12, prSenkung: 0.04 }, V3: { st: 0.15, prSenkung: 0.04 }, V4: { st: 0.15, prSenkung: 0.04 }, V5: { st: 0.14, prSenkung: 0.04 }, V6: { st: 0.12, prSenkung: 0.03 }
        },
        lsb: {
            name: 'Linksschenkelblock',
            alle: { breite: 1.7 },
            I: { q: 0.06, r: 0.3, s: 0.12, t: -0.45, st: -0.08 }, II: { q: 0.1, r: -0.2, s: 0.2, t: -0.35, st: -0.05 },
            V1: { r: -0.14, s: -0.5, t: 0.25, st: 0.2 }, V2: { r: -0.28, s: -0.4, t: 0.2, st: 0.28 }, V3: { r: -0.6, s: -0.6, t: 0.15, st: 0.22 },
            V4: { r: -0.6, s: -0.2, st: 0.1 }, V5: { q: 0.08, r: -0.1, s: 0.2, t: -0.5, st: -0.1 }, V6: { q: 0.08, r: 0.1, s: 0.1, t: -0.45, st: -0.12 }
        },
        rsb: {
            name: 'Rechtsschenkelblock',
            alle: { breite: 1.25 },
            I: { s: -0.06, rStrich: -0.42 }, II: { rStrich: -0.1 },
            V1: { r: 0.06, s: 0.5, rStrich: 0.95, t: -0.3 }, V2: { s: 0.8, rStrich: 0.7, t: -0.55 }, V3: { s: 0.35, rStrich: 0.3, t: -0.25 },
            V4: { rStrich: -0.15 }, V5: { rStrich: -0.32 }, V6: { s: -0.04, rStrich: -0.45 }
        }
    };

    /** Werte aller 12 Ableitungen für einen Befund (Schlüssel aus BEFUNDE12 oder eigenes Objekt) */
    function ableitungsWerte(befund) {
        var b = typeof befund === 'string' ? BEFUNDE12[befund] : (befund || BEFUNDE12.normal);
        if (!b) throw new Error('Unbekannter 12-Kanal-Befund: ' + befund);
        var alle = b.alle || {}, w = {};
        EIGENE.forEach(function (a) {
            var n = NORMAL12[a], d = b[a] || {}, x = {};
            ZAHLEN.forEach(function (k) { x[k] = (n[k] || 0) + (d[k] || 0); });
            MERKMALE.forEach(function (k) { if (d[k] != null) x[k] = d[k]; else if (alle[k] != null) x[k] = alle[k]; });
            w[a] = x;
        });
        function aus(fi, fii) {
            var x = {};
            ZAHLEN.forEach(function (k) { x[k] = fi * w.I[k] + fii * w.II[k]; });
            MERKMALE.forEach(function (k) { if (alle[k] != null) x[k] = alle[k]; });
            return x;
        }
        w.III = aus(-1, 1); w.aVR = aus(-0.5, -0.5); w.aVL = aus(1, -0.5); w.aVF = aus(-0.5, 1);
        return w;
    }

    // Überträgt die Werte einer Ableitung auf einen Schlag (Ausgangspunkt: Ableitung II des Rhythmus)
    function ableitungAnwenden(e, a) {
        if (e.art === 'p') { e.pHoehe = e.pHoehe * a.p / 0.14; return; }
        if (e.art !== 'n') { e.amp *= a.breit; return; }
        e.qrs = [a.q, a.r, a.s];
        e.pHoehe = e.pHoehe * a.p / 0.14;
        e.tHoehe = e.tHoehe - 0.3 + a.t;
        e.st = (e.st || 0) + a.st;
        if (a.tNach) e.tNach = a.tNach;
        if (a.prSenkung) e.prSenkung = a.prSenkung;
        if (a.rStrich) e.rStrich = a.rStrich;
        if (a.stForm) e.stForm = a.stForm;
        if (a.tSpitz) e.tSpitz = a.tSpitz;
        if (a.breite) e.breite = a.breite;
    }

    /* ---------- Artefakte ---------- */
    function artefaktFunktion(rng, art) {
        var a = art || {};
        var muskel = [];
        if (a.muskel) for (var i = 0; i < 6; i++) muskel.push({ f: zwischen(rng, 18, 45), ph: zwischen(rng, 0, 6.28), a: zwischen(rng, 0.015, 0.035) });
        var bewegung = [];
        if (a.bewegung) for (var j = 0; j < 4; j++) bewegung.push({ f: zwischen(rng, 1.6, 4.5), ph: zwischen(rng, 0, 6.28), a: zwischen(rng, 0.25, 0.5) });
        return function (t) {
            var v = 0;
            if (a.netz) v += 0.07 * Math.sin(6.2832 * 50 * t);
            if (a.basislinie) v += 0.35 * Math.sin(6.2832 * 0.28 * t) + 0.12 * Math.sin(6.2832 * 0.61 * t + 1.3);
            if (a.muskel) {
                var hull = 0.6 + 0.4 * Math.sin(6.2832 * 0.7 * t);
                for (var i = 0; i < muskel.length; i++) v += hull * muskel[i].a * Math.sin(6.2832 * muskel[i].f * t + muskel[i].ph);
            }
            if (a.bewegung && t >= (a.bewegung.von || 0) && t <= (a.bewegung.bis || 1e9)) {
                for (var k = 0; k < bewegung.length; k++) v += bewegung[k].a * Math.sin(6.2832 * bewegung[k].f * t + bewegung[k].ph);
            }
            return v;
        };
    }

    /**
     * Baut ein Signal.
     * @param {string} rhythmus  Schlüssel aus RHYTHMEN
     * @param {object} opt       { dauer, seed, hf, artefakte:{netz,muskel,basislinie,bewegung:{von,bis},elektrodeAb:sek}, ... }
     */
    function erzeuge(rhythmus, opt) {
        opt = opt || {};
        var def = RHYTHMEN[rhythmus];
        if (!def) throw new Error('Unbekannter Rhythmus: ' + rhythmus);
        var seed = opt.seed != null ? opt.seed : Math.floor(Math.random() * 1e9);
        var rng = zufall(seed);
        var dauer = opt.dauer || 10;
        var hf = opt.hf || Math.round(zwischen(rng, def.hf[0], def.hf[1]));
        var o = {}; for (var k in opt) if (Object.prototype.hasOwnProperty.call(opt, k)) o[k] = opt[k];
        o.hf = hf;
        var plan = def.plan(rng, dauer, o);
        var ev = plan.ev.slice().sort(function (a, b) { return a.zeit - b.zeit; });
        if (opt.form) { var nr = 0; ev.forEach(function (e) { if (e.art !== 'p') formAnwenden(e, opt.form, nr++); }); }
        var abl = opt.ableitung || null;
        if (abl) ev.forEach(function (e) { ableitungAnwenden(e, abl); });
        var fortFaktor = abl ? abl.fort : 1;
        var fort = plan.fort || null;
        var artefakt = artefaktFunktion(rng, opt.artefakte);
        var rauschRng = zufall(seed ^ 0x5bd1e995);
        var ab = opt.artefakte && opt.artefakte.elektrodeAb != null ? opt.artefakte.elektrodeAb : null;
        var zeiger = 0;

        function wert(t) {
            if (ab != null && t >= ab) return 0.004 * (rauschRng() - 0.5);
            // Zeiger für fortlaufendes Abtasten, sonst binäre Suche
            if (zeiger >= ev.length || (zeiger > 0 && ev[zeiger - 1].zeit > t - 0.8)) zeiger = suche(t - 0.8);
            while (zeiger < ev.length && ev[zeiger].zeit < t - 0.8) zeiger++;
            var v = 0;
            for (var i = zeiger; i < ev.length && ev[i].zeit <= t + 0.45; i++) {
                var e = ev[i];
                if (e.art === 'n') v += schlagNormal(t, e);
                else if (e.art === 'b') v += schlagBreit(t, e);
                else if (e.art === 'vt') v += schlagVT(t, e);
                else if (e.art === 'p') v += blockiertesP(t, e);
            }
            if (fort) v += fort(t) * fortFaktor;
            v += artefakt(t);
            v += 0.006 * (rauschRng() - 0.5);
            return v;
        }
        function suche(t) {
            var lo = 0, hi = ev.length;
            while (lo < hi) { var m = (lo + hi) >> 1; if (ev[m].zeit < t) lo = m + 1; else hi = m; }
            return lo;
        }

        // Kammerkomplexe (für Messaufgaben): R-Zacken-Zeitpunkte
        var rZacken = ev.filter(function (e) { return e.art !== 'p'; }).map(function (e) { return e.r; });
        var pWellen = [];
        ev.forEach(function (e) {
            if (e.art === 'p') pWellen.push(e.t);
            else if (e.art === 'n' && e.p) pWellen.push(e.r - QRS_VOR_R - e.pq + P_HALBE_DAUER);
        });

        // Tatsächliche mittlere Kammerfrequenz (bei Blockierungen/VES weicht sie vom Takt ab)
        var imStreifen = rZacken.filter(function (r) { return r >= 0 && r <= dauer; });
        var hfMittel = imStreifen.length > 1 ? Math.round(60 * (imStreifen.length - 1) / (imStreifen[imStreifen.length - 1] - imStreifen[0])) : 0;

        return {
            rhythmus: rhythmus,
            name: def.name,
            seed: seed,
            dauer: dauer,
            hf: def.hf[1] === 0 ? 0 : hf,
            hfMittel: hfMittel,
            wert: wert,
            ereignisse: ev,
            rZacken: rZacken,
            pWellen: pWellen,
            spikes: plan.spikes || [],
            elektrodeAb: ab
        };
    }

    /**
     * Zeitmarken eines einzelnen Normalschlags (für "Tippe auf die Welle" und Beschriftungen).
     * Liefert Abschnitte relativ zur R-Zacke r eines Schlags aus erzeuge().
     */
    function abschnitte(e) {
        var qrsBeginn = e.r - QRS_VOR_R;
        var b = e.breite || 1;
        var pMitte = qrsBeginn - e.pq + P_HALBE_DAUER;
        var qrsEnde = e.r + 0.045 * b;
        var qtEnde = qrsBeginn + qtZeit(e.rr) + (b - 1) * 0.04;
        var tGipfel = qtEnde - 0.09;
        var tBeginn = tGipfel - 0.13;
        return {
            p: [pMitte - P_HALBE_DAUER, pMitte + P_HALBE_DAUER],
            pq: [pMitte + P_HALBE_DAUER, qrsBeginn],
            qrs: [qrsBeginn, qrsEnde],
            st: [qrsEnde, tBeginn],
            t: [tBeginn, qtEnde],
            pqZeit: e.pq,
            qrsDauer: qrsEnde - qrsBeginn,
            qtZeit: qtEnde - qrsBeginn
        };
    }

    /**
     * 12-Kanal-EKG: dieselben Herzschläge (gleicher Startwert) in allen 12 Ableitungen.
     * @param {string} rhythmus  Schlüssel aus RHYTHMEN (gedacht für Sinusrhythmen und Schrittmacher)
     * @param {object} opt       wie erzeuge(), dazu befund: Schlüssel aus BEFUNDE12 (Standard 'normal')
     * @returns {{ableitungen:Object<string,object>, werte:Object<string,object>, stMm:Object<string,number>, ...}}
     */
    function zwoelf(rhythmus, opt) {
        opt = opt || {};
        var seed = opt.seed != null ? opt.seed : Math.floor(Math.random() * 1e9);
        var befund = opt.befund || 'normal';
        var werte = ableitungsWerte(befund);
        var ableitungen = {}, stMm = {};
        ABLEITUNGEN.forEach(function (a) {
            var o = {};
            for (var k in opt) if (Object.prototype.hasOwnProperty.call(opt, k) && k !== 'befund' && k !== 'form') o[k] = opt[k];
            o.seed = seed; o.ableitung = werte[a];
            ableitungen[a] = erzeuge(rhythmus, o);
            stMm[a] = Math.round(werte[a].st * 100) / 10;   // ST-Abweichung am J-Punkt in mm
        });
        var ii = ableitungen.II;
        return {
            rhythmus: rhythmus, befund: befund, name: typeof befund === 'string' ? BEFUNDE12[befund].name : '',
            seed: seed, dauer: ii.dauer, hf: ii.hf, hfMittel: ii.hfMittel,
            ableitungen: ableitungen, werte: werte, stMm: stMm, reihenfolge: ABLEITUNGEN.slice()
        };
    }

    /**
     * Fortlaufendes Signal für einen Patientenmonitor (Simulator): Die Schläge werden laufend
     * kurz im Voraus geplant, deshalb lassen sich Herzfrequenz, Rhythmus und Form jederzeit
     * ändern, ohne dass die Kurve springt. Zeit in Sekunden ab Start, nur vorwärts abfragen.
     * @param {object} opt { rhythmus, hf, form, seed }
     * @returns {{wert:function(number):number, setze:function(object, number), spikesZwischen:function(number, number):number[], zustand:function():object}}
     */
    function strom(opt) {
        opt = opt || {};
        var rng = zufall(opt.seed != null ? opt.seed : Math.floor(Math.random() * 1e9));
        var rauschRng = zufall((opt.seed || 7) ^ 0x2f6b1d3);
        var z = { rhythmus: opt.rhythmus || 'sinus', hf: opt.hf || 75, form: opt.form || null };
        var ev = [], spikes = [];
        var letzterR = null, letztesP = null, nr = 0, zaehler = 0, geplantBis = 0, zeiger = 0;
        var fort = null, fortFuer = null, flatterStart = 0;

        function hf() { return Math.max(20, Math.min(250, z.hf || 75)); }
        function neu(r, rr, extra) {
            var e = schlag(r, rr, extra);
            formAnwenden(e, z.form, nr++);
            ev.push(e);
            return e;
        }
        function fortlaufend() {
            // fortlaufende Anteile hängen nur vom Rhythmus ab, nicht von der Frequenz
            if (fortFuer === z.rhythmus) return;
            fortFuer = z.rhythmus;
            var r = z.rhythmus, frng = zufall(Math.floor(rng() * 1e9));
            if (r === 'vhf') {
                var w = [];
                for (var i = 0; i < 4; i++) w.push({ f: zwischen(frng, 5.2, 8.5), ph: zwischen(frng, 0, 6.28), a: zwischen(frng, 0.018, 0.034) });
                fort = function (t) {
                    var v = 0;
                    for (var i = 0; i < w.length; i++) v += w[i].a * Math.sin(6.2832 * w[i].f * t + w[i].ph);
                    return v * (0.75 + 0.25 * Math.sin(6.2832 * 0.37 * t));
                };
            } else if (r === 'flattern') {
                flatterStart = geplantBis;
                fort = function (t) {
                    var ph = ((t - flatterStart) / 0.2) % 1; if (ph < 0) ph += 1;
                    return 0.12 + 0.24 * (ph < 0.72 ? -ph / 0.72 : -1 + (ph - 0.72) / 0.28);
                };
            } else if (r === 'kammerflimmern') {
                var k = [];
                for (var j = 0; j < 5; j++) k.push({ f: zwischen(frng, 3.4, 7.2), ph: zwischen(frng, 0, 6.28), a: zwischen(frng, 0.12, 0.26), m: zwischen(frng, 0.15, 0.5) });
                fort = function (t) {
                    var v = 0;
                    for (var i = 0; i < k.length; i++) v += k[i].a * (0.55 + 0.45 * Math.sin(6.2832 * k[i].m * t + k[i].ph)) * Math.sin(6.2832 * k[i].f * t + k[i].ph * 1.7);
                    return v;
                };
            } else if (r === 'asystolie') {
                var ph = zwischen(frng, 0, 6.28);
                fort = function (t) { return 0.03 * Math.sin(6.2832 * 0.18 * t + ph) + 0.012 * Math.sin(6.2832 * 0.53 * t); };
            } else fort = null;
        }

        // Plant den nächsten Kammerschlag (bzw. die nächste P-Welle) nach letzterR
        function planeSchritt(ab) {
            var r = z.rhythmus, rr = 60 / hf();
            if (r === 'kammerflimmern' || r === 'asystolie') { geplantBis = ab + 0.5; return; }
            var t0 = letzterR == null ? ab + rr * rng() : letzterR;
            if (r === 'vhf') {
                var rrv = rr * zwischen(rng, 0.55, 1.45);
                neu(t0 + rrv, rrv, { p: false });
                letzterR = t0 + rrv;
            } else if (r === 'flattern') {
                var rrf = 0.2 * 4;
                neu(t0 + rrf, rrf, { p: false, tHoehe: 0.12 });
                letzterR = t0 + rrf;
            } else if (r === 'avb3') {
                // Vorhöfe und Kammern schlagen unabhängig: eigener P-Takt um 85/min
                var pp = 60 / 85;
                var bis = t0 + rr;
                if (letztesP == null) letztesP = t0 - pp * rng();
                while (letztesP + pp <= bis + 0.3) { letztesP += pp; ev.push({ art: 'p', zeit: letztesP, t: letztesP, pHoehe: 0.14 }); }
                neu(bis, rr, { art: 'b', amp: 0.95 });
                letzterR = bis;
            } else if (r === 'wenckebach' || r === 'mobitz') {
                var ppw = 60 / 84, folge = r === 'wenckebach' ? [0.18, 0.27, 0.34] : [0.18, 0.18];
                if (letztesP == null) letztesP = t0;
                letztesP += ppw;
                var stelle = zaehler++ % (folge.length + 1);
                if (stelle === folge.length) ev.push({ art: 'p', zeit: letztesP, t: letztesP, pHoehe: 0.14 });
                else {
                    var rw = letztesP + folge[stelle] + (r === 'mobitz' ? 0.02 : -0.01);
                    neu(rw, ppw, { pq: folge[stelle], breite: r === 'mobitz' ? 1.3 : 1 });
                }
                letzterR = letztesP;
            } else if (r === 'ves') {
                zaehler++;
                if (zaehler % 4 === 0) {
                    neu(t0 + rr * 0.55, rr * 0.55, { art: 'b', amp: 1.2 });
                    letzterR = t0 + rr * 2;   // kompensatorische Pause
                    neu(letzterR, rr, { pq: 0.16 });
                } else {
                    neu(t0 + rr, rr, { pq: 0.16 });
                    letzterR = t0 + rr;
                }
            } else {
                var extra = { pq: 0.16 }, schw = 0.03;
                if (r === 'sinusbrady') extra.pq = 0.17;
                else if (r === 'sinustachy') { extra.pq = 0.13; extra.tHoehe = 0.26; schw = 0.015; }
                else if (r === 'avb1') extra.pq = 0.31;
                else if (r === 'svt') { extra = { p: false, tHoehe: 0.22 }; schw = 0.004; }
                else if (r === 'ersatzAV') { extra = { p: false }; schw = 0.01; }
                else if (r === 'ersatzKammer') { extra = { art: 'b', amp: 0.95 }; schw = 0.01; }
                else if (r === 'vt') { extra = { art: 'vt', amp: zwischen(rng, 0.95, 1.05) }; schw = 0.01; }
                else if (r === 'schrittmacher') { extra = { art: 'b', amp: 1.05 }; schw = 0; }
                else if (r === 'stemi') { extra = { pq: 0.15, st: 0.32, tHoehe: 0.42 }; }
                else if (hf() > 100) { extra.pq = 0.13; extra.tHoehe = 0.26; schw = 0.015; }
                var rrs = rr * (1 + (rng() - 0.5) * schw);
                var rs = t0 + rrs;
                neu(rs, rrs, extra);
                if (r === 'schrittmacher') spikes.push(rs - 0.07);
                letzterR = rs;
            }
            geplantBis = Math.max(geplantBis, letzterR);
        }

        function planeBis(t) {
            fortlaufend();
            var sicherung = 0, vorher = ev.length;
            while (geplantBis < t && sicherung++ < 50) planeSchritt(geplantBis);
            // AV-Block III°: P-Wellen werden vor dem zugehörigen Kammerschlag geplant - zeitlich ordnen
            if (ev.length !== vorher) { ev.sort(function (a, b) { return a.zeit - b.zeit; }); zeiger = 0; }
        }

        function wert(t) {
            planeBis(t + 1.2);
            // alte Ereignisse verwerfen
            if (ev.length > 60) {
                var weg = 0;
                while (weg < ev.length && ev[weg].zeit < t - 2) weg++;
                if (weg) { ev.splice(0, weg); zeiger = Math.max(0, zeiger - weg); }
                while (spikes.length && spikes[0] < t - 2) spikes.shift();
            }
            if (zeiger > ev.length) zeiger = 0;
            while (zeiger > 0 && ev[zeiger - 1].zeit > t - 0.8) zeiger--;
            while (zeiger < ev.length && ev[zeiger].zeit < t - 0.8) zeiger++;
            var v = 0;
            for (var i = zeiger; i < ev.length && ev[i].zeit <= t + 0.45; i++) {
                var e = ev[i];
                if (e.art === 'n') v += schlagNormal(t, e);
                else if (e.art === 'b') v += schlagBreit(t, e);
                else if (e.art === 'vt') v += schlagVT(t, e);
                else if (e.art === 'p') v += blockiertesP(t, e);
            }
            if (fort) v += fort(t);
            return v + 0.006 * (rauschRng() - 0.5);
        }

        /** Neue Einstellungen ab Zeitpunkt jetzt: bereits begonnene Schläge laufen zu Ende. */
        function setze(neuOpt, jetzt) {
            var wechsel = (neuOpt.rhythmus && neuOpt.rhythmus !== z.rhythmus) || ('form' in neuOpt && neuOpt.form !== z.form);
            if (neuOpt.hf != null) z.hf = neuOpt.hf;
            if (!wechsel) return;
            if (neuOpt.rhythmus) z.rhythmus = neuOpt.rhythmus;
            if ('form' in neuOpt) z.form = neuOpt.form || null;
            var grenze = (jetzt || 0) + 0.05;
            ev = ev.filter(function (e) { return e.zeit <= grenze; });
            spikes = spikes.filter(function (sp) { return sp <= grenze; });
            zeiger = 0; zaehler = 0; letztesP = null;
            var letzte = ev.filter(function (e) { return e.art !== 'p'; });
            letzterR = letzte.length ? letzte[letzte.length - 1].zeit : grenze;
            geplantBis = Math.max(grenze, letzterR);
        }

        function spikesZwischen(t0, t1) {
            var out = [];
            for (var i = 0; i < spikes.length; i++) if (spikes[i] > t0 && spikes[i] <= t1) out.push(spikes[i]);
            return out;
        }

        // Letzter Kammerschlag bis t (für eine passende Pulskurve): { r, rr } oder null
        function schlagVor(t) {
            planeBis(t + 1.2);
            for (var i = ev.length - 1; i >= 0; i--) if (ev[i].art !== 'p' && ev[i].zeit <= t) return { r: ev[i].zeit, rr: ev[i].rr };
            return null;
        }

        return { wert: wert, setze: setze, spikesZwischen: spikesZwischen, schlagVor: schlagVor, zustand: function () { return { rhythmus: z.rhythmus, hf: z.hf, form: z.form }; } };
    }

    global.EKGSignal = {
        RHYTHMEN: RHYTHMEN, FORMEN: FORMEN, erzeuge: erzeuge, strom: strom, abschnitte: abschnitte, zufall: zufall,
        ABLEITUNGEN: ABLEITUNGEN, BEFUNDE12: BEFUNDE12, ableitungsWerte: ableitungsWerte, zwoelf: zwoelf
    };
})(window);
