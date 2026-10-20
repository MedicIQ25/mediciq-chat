const memberstackAdmin = require('@memberstack/admin');

// Login-Pflicht fuer die KI-Endpunkte (gleiches Muster wie im Repo medicIQ-notsan-engine): verlangt einen
// gueltigen Memberstack-Token im Authorization-Header, ohne eine bestimmte Rolle vorauszusetzen.
//
// verifyToken prueft die Signatur ueber die oeffentlichen Schluessel von Memberstack, die sich alle
// Memberstack-Apps teilen. Deshalb wird zusaetzlich das "aud" des Tokens gegen die App-ID von medicIQ
// geprueft – sonst ginge auch der Token einer beliebigen fremden Memberstack-App durch.
// Ein geheimer Schluessel ist dafuer nicht noetig.
const APP_ID = process.env.MEMBERSTACK_APP_ID || 'app_cmfmhnj92003v0wsgay1bdpn0';

async function requireMember(event) {
    const headers = event.headers || {};
    const authHeader = headers.authorization || headers.Authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
        return { authorized: false, statusCode: 401, error: 'Kein Autorisierungstoken übermittelt. Bitte einloggen.' };
    }
    const token = authHeader.substring(7).trim();

    try {
        const memberstack = memberstackAdmin.init(process.env.MEMBERSTACK_SECRET_KEY);
        const tokenPayload = await memberstack.verifyToken({ token, audience: APP_ID });
        if (!tokenPayload || !tokenPayload.id) throw new Error('Token ohne Mitglied');
        return { authorized: true, memberId: tokenPayload.id };
    } catch (err) {
        return { authorized: false, statusCode: 401, error: 'Ungültiges oder abgelaufenes Token. Bitte neu einloggen.' };
    }
}

module.exports = { requireMember, APP_ID };
