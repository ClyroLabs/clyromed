import os
import sys
import logging
from dotenv import load_dotenv
from colorama import init, Fore, Style

# Load environment
load_dotenv()
init(autoreset=True)

# Configura Mock para OpenAI se a chave estiver vazia (Opcional, mas útil para teste extremo)
if not os.getenv("OPENAI_API_KEY"):
    print(Fore.YELLOW + "⚠ AVISO: OpenAI API Key não encontrada no .env. O bot pode falhar ou precisa ser mockado.")
    # Aqui poderíamos mockar o client da OpenAI também, mas vamos assumir que o user quer testar a inteligencia.

# Importa módulos do app.py
# Precisamos adicionar o diretório atual ao path para importar corretamente se rodar de fora
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import app

# --- MOCKING ---
# Substitui a função de envio do WhatsApp para imprimir no console
def mock_send_whatsapp_message(to_number, text_body):
    print(f"\n{Fore.GREEN}🤖 Bot ({to_number}): {Style.RESET_ALL}{text_body}\n")

app.send_whatsapp_message = mock_send_whatsapp_message

# Mock da OpenAI se a chave for placeholder ou inválida
if "xxxx" in os.getenv("OPENAI_API_KEY", "") or not os.getenv("OPENAI_API_KEY"):
    print(Fore.YELLOW + "⚠ AVISO: Usando MOCK da OpenAI (Chave não configurada). Respostas serão fixas.")
    
    class MockChoice:
        def __init__(self, content):
            self.message = type('obj', (object,), {'content': content, 'tool_calls': None})

    class MockResponse:
        def __init__(self, content):
            self.choices = [MockChoice(content)]

    class MockCompletions:
        def create(self, *args, **kwargs):
            # Simula respostas baseadas no histórico ou input
            messages = kwargs.get('messages', [])
            last_msg = messages[-1]['content'].lower()
            
            if "disponibilidade" in last_msg or "consulta" in last_msg:
                 return MockResponse("Claro! Vou verificar a agenda. (Simulação: Imagine que cheguei na função check_availability)")
            
            return MockResponse("Sou uma IA simulada. Configure a chave real para eu pensar de verdade! Mas o fluxo de consentimento já funcionou.")

    class MockClient:
        def __init__(self):
            self.chat = type('obj', (object,), {'completions': MockCompletions()})

    app.client = MockClient()

# Remove logs do Flask/Requests para limpar a tela
logging.getLogger("werkzeug").setLevel(logging.ERROR)
logging.getLogger("urllib3").setLevel(logging.ERROR)
app.logger.setLevel(logging.ERROR)

def main():
    print(Fore.CYAN + "="*50)
    print(Fore.CYAN + "   CLYRO MED - AMBIENTE DE SIMULAÇÃO (TERMINAL)")
    print(Fore.CYAN + "="*50)
    print("Este ambiente simula o WhatsApp. Digite sua mensagem abaixo.")
    print("Digite 'sair' para encerrar.\n")
    
    # Número de teste
    test_phone = "5511999999999"
    
    while True:
        try:
            user_input = input(f"{Fore.BLUE}👤 Você ({test_phone}): {Style.RESET_ALL}")
            
            if user_input.lower() in ["sair", "exit", "quit"]:
                print("Encerrando simulação...")
                break
                
            if not user_input.strip():
                continue
            
            # Chama a função principal de processamento do app.py
            # Note que process_message_with_ai é síncrona/bloqueante aqui, o que é perfeito para terminal
            app.process_message_with_ai(test_phone, user_input)
            
        except KeyboardInterrupt:
            print("\nEncerrando...")
            break
        except Exception as e:
            print(f"{Fore.RED}Erro na simulação: {e}{Style.RESET_ALL}")

if __name__ == "__main__":
    main()
