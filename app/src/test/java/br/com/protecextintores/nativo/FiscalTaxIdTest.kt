package br.com.protecextintores.nativo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FiscalTaxIdTest {
    @Test fun acceptsNumericAndAlphanumeric() {
        assertEquals("12345678000190", normalizeFiscalTaxId("12.345.678/0001-90"))
        assertEquals("12ABC34501DE35", normalizeFiscalTaxId("12.abc.345/01de-35"))
        assertEquals("", normalizeFiscalTaxId(""))
    }
    @Test fun rejectsMalformedInputs() {
        assertNull(normalizeFiscalTaxId("123"))
        assertNull(normalizeFiscalTaxId("12.ABC.345/01DE-AA"))
        assertNull(normalizeFiscalTaxId("12.ABC.345/01DE-3!"))
    }
}
