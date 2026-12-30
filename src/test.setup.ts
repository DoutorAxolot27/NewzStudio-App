// O jsdom diz que o computador está em inglês. Os testes leem a tela em português, a não ser os do idioma.
Object.defineProperty(navigator, "language", { value: "pt-BR", configurable: true });
