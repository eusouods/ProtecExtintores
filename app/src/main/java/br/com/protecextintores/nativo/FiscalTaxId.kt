package br.com.protecextintores.nativo

import java.util.Locale

/** Accepts both existing numeric CNPJs and the new alphanumeric format. */
internal fun normalizeFiscalTaxId(value: String): String? {
    val text = value.trim().uppercase(Locale.ROOT)
    if (!Regex("[A-Z0-9./\\-\\s]*").matches(text)) return null
    val normalized = text.filter { it in 'A'..'Z' || it in '0'..'9' }
    if (normalized.isEmpty()) return ""
    return normalized.takeIf { Regex("[A-Z0-9]{12}[0-9]{2}").matches(it) }
}
