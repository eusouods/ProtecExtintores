package br.com.protecextintores.nativo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun MasterScreen(vm: AppVm) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("Gestão de empresas", style = MaterialTheme.typography.headlineMedium)
        Text("Escolha uma empresa para abrir o painel administrativo.", style = MaterialTheme.typography.bodyMedium)
        if (vm.masterCompanies.isEmpty()) Text("Nenhuma empresa ativa disponível.")
        vm.masterCompanies.forEach { company ->
            OutlinedButton(onClick = { vm.openMasterCompany(company) }, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth()) {
                    Text(company.name.ifBlank { "Empresa" }, style = MaterialTheme.typography.titleMedium)
                    Text(company.slug, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        OutlinedButton(onClick = { vm.logout() }, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) { Text("Sair") }
    }
}
