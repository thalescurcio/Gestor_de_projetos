export interface ApiServiceStatus {
  configured: boolean
  valid: boolean | null
}

export interface ApiSettingsStatus {
  serpApi: ApiServiceStatus
  melhorEnvio: ApiServiceStatus & { environment: string }
  mercadoLivre: ApiServiceStatus
}

export interface SaveApiKeysInput {
  serpApiKey?: string
  melhorEnvioToken?: string
  mercadoLivreToken?: string
  melhorEnvioEnvironment?: string
}

export interface SettingsApi {
  getStatus: () => Promise<ApiSettingsStatus>
  saveKeys: (input: SaveApiKeysInput) => Promise<ApiSettingsStatus>
}
