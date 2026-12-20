package br.com.protecextintores.nativo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.util.Locale

private val fiscalUfs = setOf("AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO")
private val fiscalRegimes = listOf("indefinido" to "A confirmar", "mei" to "MEI", "simples" to "Simples Nacional", "presumido" to "Lucro presumido", "real" to "Lucro real", "outro" to "Outro")
private val fiscalDocuments = listOf("indefinido" to "A confirmar", "servico" to "Serviço (NFS-e)", "produto" to "Produto (NF-e)", "ambos" to "Serviço e produto")
private val fiscalIssuers = listOf("indefinido" to "A definir", "nacional" to "Nacional", "municipal" to "Municipal", "provedor" to "Provedor fiscal")
private fun fiscalLabel(options: List<Pair<String, String>>, value: String) = options.firstOrNull { it.first == value }?.second ?: options.first().second
private fun fiscalChoice(options: List<Pair<String, String>>, value: String) = options.firstOrNull { it.first == value }?.first ?: "indefinido"

@Composable
internal fun FiscalSetup(settings: JSONObject, busy: Boolean, close: () -> Unit, save: (JSONObject) -> Unit) {
    val initial = remember(settings) { settings.optJSONObject("fiscalSetup") ?: settings.optJSONObject("fiscalPreparation") ?: JSONObject() }
    var step by remember(initial) { mutableIntStateOf(0) }
    var legalName by remember(initial) { mutableStateOf(initial.str("legalName")) }
    var taxId by remember(initial) { mutableStateOf(initial.str("taxId")) }
    var street by remember(initial) { mutableStateOf(initial.str("street")) }
    var addressNumber by remember(initial) { mutableStateOf(initial.str("addressNumber")) }
    var addressExtra by remember(initial) { mutableStateOf(initial.str("addressExtra")) }
    var district by remember(initial) { mutableStateOf(initial.str("district")) }
    var postalCode by remember(initial) { mutableStateOf(initial.str("postalCode")) }
    var city by remember(initial) { mutableStateOf(initial.str("city")) }
    var uf by remember(initial) { mutableStateOf(initial.str("uf")) }
    var cityCode by remember(initial) { mutableStateOf(initial.str("cityCode")) }
    var municipalRegistration by remember(initial) { mutableStateOf(initial.str("municipalRegistration")) }
    var serviceCode by remember(initial) { mutableStateOf(initial.str("serviceCode")) }
    var municipalTaxCode by remember(initial) { mutableStateOf(initial.str("municipalTaxCode")) }
    var nbsCode by remember(initial) { mutableStateOf(initial.str("nbsCode")) }
    var taxRegime by remember(initial) { mutableStateOf(fiscalChoice(fiscalRegimes,initial.str("taxRegime"))) }
    var documentType by remember(initial) { mutableStateOf(fiscalChoice(fiscalDocuments,initial.str("documentType"))) }
    var issuerMode by remember(initial) { mutableStateOf(fiscalChoice(fiscalIssuers,initial.str("issuerMode"))) }
    var choosing by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val titles = listOf("Empresa", "Endereço", "Município", "Serviço e emissor", "Conferir")
    val normalizedTaxId = normalizeFiscalTaxId(taxId)

    ProtecDialog(onDismissRequest = { if (!busy) close() }, title = { Text("Preparação fiscal") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Etapa ${step + 1} de ${titles.size} · ${titles[step]}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            Text("Salve os dados desta empresa para preparar a integração. A emissão de notas ainda não está disponível.", style = MaterialTheme.typography.bodySmall)
            when (step) {
                0 -> {
                    FiscalField("Razão social (opcional)", legalName, { legalName = it.take(120) }, busy)
                    FiscalField("CNPJ (opcional)", taxId, { value -> taxId = value.uppercase(Locale.ROOT).filter { it in '0'..'9' || it in 'A'..'Z' || it in "./-" }.take(18) }, busy)
                }
                1 -> {
                    FiscalField("Logradouro (opcional)", street, { street = it.take(120) }, busy)
                    FiscalField("Número (opcional)", addressNumber, { addressNumber = it.take(20) }, busy)
                    FiscalField("Complemento (opcional)", addressExtra, { addressExtra = it.take(80) }, busy)
                    FiscalField("Bairro (opcional)", district, { district = it.take(80) }, busy)
                    FiscalField("CEP (opcional)", postalCode, { value -> postalCode = value.filter { it in '0'..'9' || it == '-' }.take(9) }, busy, KeyboardType.Number)
                }
                2 -> {
                    FiscalField("Município (opcional)", city, { city = it.take(120) }, busy)
                    FiscalField("UF (opcional)", uf, { uf = it.uppercase(Locale.ROOT).take(2) }, busy)
                    FiscalField("Código IBGE do município (opcional)", cityCode, { value -> cityCode = value.filter { it in '0'..'9' }.take(7) }, busy, KeyboardType.Number)
                    FiscalField("Inscrição municipal (opcional)", municipalRegistration, { municipalRegistration = it.take(40) }, busy)
                }
                3 -> {
                    FiscalOption("Regime tributário", fiscalLabel(fiscalRegimes,taxRegime), busy) { choosing = "regime" }
                    FiscalField("Código nacional do serviço (opcional)", serviceCode, { serviceCode = it.take(40) }, busy)
                    FiscalField("Código municipal de tributação (opcional)", municipalTaxCode, { municipalTaxCode = it.take(40) }, busy)
                    FiscalField("Código NBS (opcional)", nbsCode, { nbsCode = it.take(15) }, busy)
                    FiscalOption("Tipo de documento", fiscalLabel(fiscalDocuments,documentType), busy) { choosing = "document" }
                    FiscalOption("Emissor pretendido", fiscalLabel(fiscalIssuers,issuerMode), busy) { choosing = "issuer" }
                    Text("Confirme o regime, o serviço e o tipo de nota com o contador. Nenhuma senha ou certificado é solicitado aqui.", style = MaterialTheme.typography.bodySmall)
                }
                else -> {
                    Text("Confira os dados", fontWeight = FontWeight.SemiBold)
                    Text("Empresa: ${legalName.ifBlank { "Não informada" }}")
                    Text("CNPJ: ${normalizedTaxId.orEmpty().ifBlank { "Não informado" }}")
                    Text("Endereço: ${listOf(street, addressNumber, addressExtra, district).filter { it.isNotBlank() }.joinToString(", ").ifBlank { "Não informado" }}")
                    Text("CEP: ${postalCode.ifBlank { "Não informado" }}")
                    Text("Município / UF: ${city.ifBlank { "Não informado" }} / ${uf.ifBlank { "—" }}")
                    Text("Código IBGE: ${cityCode.ifBlank { "Não informado" }}")
                    Text("Inscrição municipal: ${municipalRegistration.ifBlank { "Não informada" }}")
                    Text("Regime: ${fiscalLabel(fiscalRegimes,taxRegime)}")
                    Text("Código nacional do serviço: ${serviceCode.ifBlank { "Não informado" }}")
                    Text("Código municipal do serviço: ${municipalTaxCode.ifBlank { "Não informado" }}")
                    Text("Código NBS: ${nbsCode.ifBlank { "Não informado" }}")
                    Text("Documento: ${fiscalLabel(fiscalDocuments,documentType)}")
                    Text("Emissor: ${fiscalLabel(fiscalIssuers,issuerMode)}")
                    Text("Salvar não habilita nem emite nota fiscal. A integração será necessária.", style = MaterialTheme.typography.bodySmall)
                }
            }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
    }, dismissButton = {
        ExpressiveTextButton(onClick = { if (step == 0) close() else { step--; error = "" } }, enabled = !busy) { Text(if (step == 0) "Cancelar" else "Voltar") }
    }, confirmButton = {
        ExpressiveButton(enabled = !busy, onClick = {
            error = when {
                step == 0 && taxId.isNotBlank() && normalizedTaxId == null -> "Informe os 14 caracteres do CNPJ, com os dois últimos numéricos, ou deixe o campo vazio."
                step == 1 && postalCode.isNotBlank() && postalCode.count { it in '0'..'9' } != 8 -> "Informe os 8 dígitos do CEP ou deixe o campo vazio."
                step == 2 && uf.isNotBlank() && uf !in fiscalUfs -> "Informe uma UF válida ou deixe o campo vazio."
                step == 2 && cityCode.isNotBlank() && cityCode.length != 7 -> "Informe os 7 dígitos do código IBGE ou deixe o campo vazio."
                else -> ""
            }
            if (error.isBlank()) {
                if (step < 4) step++ else {
                    val value = JSONObject().put("legalName", legalName.trim()).put("taxId", normalizedTaxId.orEmpty())
                        .put("street", street.trim()).put("addressNumber", addressNumber.trim()).put("addressExtra", addressExtra.trim())
                        .put("district", district.trim()).put("postalCode", postalCode.filter { it in '0'..'9' })
                        .put("city", city.trim()).put("uf", uf).put("cityCode", cityCode)
                        .put("municipalRegistration", municipalRegistration.trim()).put("taxRegime", taxRegime)
                        .put("documentType", documentType).put("serviceCode", serviceCode.trim()).put("municipalTaxCode", municipalTaxCode.trim())
                        .put("nbsCode", nbsCode.trim()).put("issuerMode", issuerMode)
                    save(JSONObject().put("fiscalSetup", value))
                }
            }
        }) { Text(if (step == 4) "Salvar dados" else "Próximo") }
    })
    val options = when (choosing) { "regime" -> fiscalRegimes; "document" -> fiscalDocuments; "issuer" -> fiscalIssuers; else -> emptyList() }
    if (options.isNotEmpty()) {
        val selected = when (choosing) { "regime" -> taxRegime; "document" -> documentType; else -> issuerMode }
        ProtecOptions("Selecionar", options.map { SheetOption(it.first, it.second) }, selected,
            close = { choosing = "" }, choose = { value ->
                when (choosing) { "regime" -> taxRegime = value; "document" -> documentType = value; "issuer" -> issuerMode = value }
                choosing = ""
            })
    }
}

@Composable
private fun FiscalField(label: String, value: String, onValueChange: (String) -> Unit, busy: Boolean, keyboard: KeyboardType = KeyboardType.Text) {
    OutlinedTextField(value, onValueChange, modifier = Modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true,
        enabled = !busy, keyboardOptions = KeyboardOptions(keyboardType = keyboard))
}

@Composable
private fun FiscalOption(label: String, value: String, busy: Boolean, open: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium)
        SoftButton(value, enabled = !busy, onClick = open)
    }
}
