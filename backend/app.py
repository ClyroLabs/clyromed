import os
import json
import logging
from flask import Flask, request, jsonify
import requests
from dotenv import load_dotenv
from openai import OpenAI

# 1. Configuração e Variáveis de Ambiente
load_dotenv()

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
logger = app.logger

# Credenciais Z-API
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
ZAPI_INSTANCE_ID = os.getenv("ZAPI_INSTANCE_ID")
ZAPI_TOKEN = os.getenv("ZAPI_TOKEN")
ZAPI_CLIENT_TOKEN = os.getenv("ZAPI_CLIENT_TOKEN")

# Inicializa cliente OpenAI
client = OpenAI(api_key=OPENAI_API_KEY)

# Memória simples em tempo de execução (Para produção, usar Banco de Dados)
# Formato: { "5511999999999": { "consent": bool, "history": [] } }
user_sessions = {}

# 2. Definição de Ferramentas (Function Calling)
tools = [
    {
        "type": "function",
        "function": {
            "name": "check_availability",
            "description": "Verifica horários disponíveis para agendamento de telemedicina.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {
                        "type": "string",
                        "description": "Data desejada para consulta (formato AAAA-MM-DD ou 'hoje', 'amanhã')."
                    }
                },
                "required": ["date"]
            }
        }
    }
]

# Função Mock (Simulada)
def check_availability(date):
    """Simula uma consulta ao banco de dados de agendamentos."""
    return json.dumps({
        "status": "success",
        "date": date,
        "available_slots": ["09:00", "10:30", "14:15", "16:00"],
        "message": "Horários de Brasília."
    })

# 3. System Prompt (Cérebro Legislativo)
SYSTEM_PROMPT = """
Você é o Assistente Virtual da Clyro Med. Seu tom é profissional, empático e eficiente.

REGRAS DE OURO (LEI 14.510/22):
1. NUNCA dê diagnósticos médicos.
   - Se o usuário perguntar "o que é essa dor?", responda: "Como assistente virtual, não posso realizar diagnósticos. Vou agendar uma consulta para que o médico avalie."
2. EMERGÊNCIAS:
   - Se o usuário relatar falta de ar, dor no peito, desmaio ou sangramento intenso, oriente ir ao Pronto Socorro IMEDIATAMENTE.
3. FLUXO:
   - Colete o motivo da consulta de forma breve.
   - Use a ferramenta `check_availability` para ver horários quando o usuário demonstrar interesse.
   - Confirme o agendamento (simulado).
   - Se o usuário não aceitou os termos no início (verificado pelo sistema), peça consentimento. (O sistema gerencia isso, mas você reforça se necessário).

Seja conciso. Respostas curtas funcionam melhor no WhatsApp.
"""

# 4. Helpers do WhatsApp via Z-API
def send_whatsapp_message(to_number, text_body):
    """Envia mensagem de texto via Z-API."""
    url = f"https://api.z-api.io/instances/{ZAPI_INSTANCE_ID}/token/{ZAPI_TOKEN}/send-text"
    headers = {
        "Content-Type": "application/json",
        "Client-Token": ZAPI_CLIENT_TOKEN
    }
    # Z-API espera o número com código do país sem o '+'
    # Ex: "5511999999999" (já vem nesse formato pelo webhook)
    data = {
        "phone": to_number,
        "message": text_body
    }

    try:
        response = requests.post(url, headers=headers, json=data)
        response.raise_for_status()
        logger.info(f"Mensagem enviada para {to_number} via Z-API")
    except requests.exceptions.HTTPError as e:
        logger.error(f"Erro HTTP ao enviar mensagem Z-API: {e} | Resposta: {response.text}")
    except Exception as e:
        logger.error(f"Erro ao enviar mensagem via Z-API: {e}")

# 5. Lógica de IA (OpenAI)
def process_message_with_ai(user_phone, user_message):
    # Inicializa sessão se não existir
    if user_phone not in user_sessions:
        user_sessions[user_phone] = {"consent": False, "history": []}

    session = user_sessions[user_phone]

    # Verifica Consentimento (Regra Legal)
    if not session["consent"]:
        if any(word in user_message.lower() for word in ['sim', 'aceito', 'concordo', 'ok']):
            session["consent"] = True
            welcome_back = "Obrigado! Agora podemos prosseguir. Como posso ajudar com sua saúde hoje?"
            session["history"].append({"role": "assistant", "content": welcome_back})
            send_whatsapp_message(user_phone, welcome_back)
            return
        else:
            legal_disclaimer = (
                "Olá! Sou o assistente da Clyro Med. Antes de continuarmos, preciso do seu consentimento. "
                "Este é um serviço de triagem e agendamento, não substitui atendimento de emergência. "
                "Seus dados serão tratados conforme a LGPD. Você aceita prosseguir? (Responda SIM)"
            )
            send_whatsapp_message(user_phone, legal_disclaimer)
            return

    # Adiciona mensagem do usuário ao histórico
    session["history"].append({"role": "user", "content": user_message})

    # Mantém histórico curto (últimas 10 mensagens) para economizar tokens
    if len(session["history"]) > 10:
        session["history"] = session["history"][-10:]

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ] + session["history"]

    try:
        # Primeira chamada ao GPT
        response = client.chat.completions.create(
            model="gpt-4o",
            messages=messages,
            tools=tools,
            tool_choice="auto"
        )

        response_message = response.choices[0].message

        # Verifica se a IA quer chamar uma função (Tool Call)
        if response_message.tool_calls:
            messages.append(response_message)

            for tool_call in response_message.tool_calls:
                if tool_call.function.name == "check_availability":
                    args = json.loads(tool_call.function.arguments)
                    function_response = check_availability(args.get("date"))

                    messages.append({
                        "tool_call_id": tool_call.id,
                        "role": "tool",
                        "name": "check_availability",
                        "content": function_response
                    })

            # Segunda chamada ao GPT (com o resultado da função)
            final_response = client.chat.completions.create(
                model="gpt-4o",
                messages=messages
            )
            bot_reply = final_response.choices[0].message.content
        else:
            bot_reply = response_message.content

        # Envia resposta e salva no histórico
        if bot_reply:
            session["history"].append({"role": "assistant", "content": bot_reply})
            send_whatsapp_message(user_phone, bot_reply)

    except Exception as e:
        logger.error(f"Erro na OpenAI: {e}")
        send_whatsapp_message(user_phone, "Desculpe, tive um erro interno. Tente novamente em instantes.")


# 6. Rotas do Webhook
@app.route("/webhook", methods=["GET"])
def verify_webhook():
    """
    Z-API não exige verificação de token no GET.
    Retornamos 200 OK para confirmar que o endpoint está ativo.
    """
    return jsonify({"status": "ok"}), 200


@app.route("/webhook", methods=["POST"])
def webhook_handler():
    """
    Recebe mensagens do WhatsApp via Z-API.

    Payload Z-API (mensagem de texto recebida):
    {
        "phone": "5511999999999",
        "type": "TEXT",
        "text": { "message": "Olá" },
        ...
    }
    """
    try:
        body = request.get_json()

        if not body:
            return jsonify({"status": "ignored", "reason": "empty body"}), 200

        message_type = body.get("type", "")
        phone = body.get("phone", "")

        # Ignora mensagens que não são de texto ou de saída (enviadas pelo bot)
        if message_type != "TEXT":
            logger.info(f"Tipo de mensagem ignorado: {message_type}")
            return jsonify({"status": "ignored", "reason": "non-text message"}), 200

        # Ignora mensagens enviadas pelo próprio bot (fromMe)
        if body.get("fromMe", False):
            return jsonify({"status": "ignored", "reason": "own message"}), 200

        message_text = body.get("text", {}).get("message", "").strip()

        if not phone or not message_text:
            return jsonify({"status": "ignored", "reason": "missing phone or text"}), 200

        logger.info(f"Mensagem recebida de {phone}: {message_text}")
        process_message_with_ai(phone, message_text)

        return jsonify({"status": "received"}), 200

    except Exception as e:
        logger.error(f"Erro no webhook: {e}")
        return jsonify({"status": "error"}), 500


if __name__ == "__main__":
    logger.info("Iniciando servidor Clyro Med (Z-API)...")
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", 5000)))
