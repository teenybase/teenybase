export function randomString(len: number) {
    const vals = crypto.getRandomValues(new Uint8Array(Math.ceil(len / 2)))
    return Array.from(vals).map((b) => b.toString(16).padStart(2, '0')).join('').substring(0, len)
}

// todo dont use base64 since it will be used in urls? but urls are case sensitive. we can also not use nice and use full uuid and convert to short form
/**
 * Generate a UUID v4
 * https://stackoverflow.com/a/53723395/2229899
 */
export function uuidV4(b64 = false, nice = true){
    const ho = (n: number, p: number) => n.toString(16).padStart(p, '0'); /// Return the hexadecimal text representation of number `n`, padded with zeroes to be of length `p`
    const data = crypto.getRandomValues(new Uint8Array(16)); /// Fill the buffer with random data
    data[6] = (data[6] & 0xf) | 0x40; /// Patch the 6th byte to reflect a version 4 UUID
    data[8] = (data[8] & 0x3f) | 0x80; /// Patch the 8th byte to reflect a variant 1 UUID (version 4 UUIDs are)

    /// Return the Base64-encoded representation of the UUID - https://github.com/taskcluster/slugid/blob/db19090389b815f52d0f5baae72b2555a9f37008/src/slugid.js#L73
    if(b64) {
        if(nice) data[0] = data[0] & 0x7f;  // unset first bit to ensure [A-Za-f] first char
        return btoa(String.fromCharCode(...data))
            .replace(/\+/g, '-')  // Replace + with - (see RFC 4648, sec. 5)
            .replace(/\//g, '_')  // Replace / with _ (see RFC 4648, sec. 5)
            .substring(0, 22) // Drop '==' padding
    }

    const view = new DataView(data.buffer); /// Create a view backed by the 16-byte buffer
    /// Compile the canonical textual form from the array data
    return `${ho(view.getUint32(0), 8)}-${ho(view.getUint16(4), 4)}-${ho(view.getUint16(6), 4)}-${ho(view.getUint16(8), 4)}-${ho(view.getUint32(10), 8)}${ho(view.getUint16(14), 4)}`;
}

export function generateUid(): string {
    return uuidV4(true, true)
}

/**
 * A string of `length` decimal digits, uniform over all 10^length values (leading zeros included).
 * Each digit comes from one random byte by rejection sampling: bytes 250-255 are discarded, so
 * `byte % 10` has no modulo bias (250 is a multiple of 10).
 */
export function generateNumericCode(length: number): string {
    if (!Number.isInteger(length) || length < 1 || length > 64) throw new Error(`generateNumericCode: invalid length ${length}`)
    let code = ''
    while (code.length < length) {
        // ~2.3% of bytes are rejected, so a buffer of 2x the remaining digits almost always finishes in one round.
        const bytes = crypto.getRandomValues(new Uint8Array((length - code.length) * 2))
        for (let i = 0; i < bytes.length && code.length < length; i++) {
            if (bytes[i] < 250) code += String(bytes[i] % 10)
        }
    }
    return code
}
