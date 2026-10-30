<?php

namespace Acme\Mail;

final class Mailer
{
    public const string ENDPOINT = 'https://api.example-mail.com/v3/send';
    final protected const int|float TIMEOUT = 10;

    public function __construct(
        readonly private string $apiKey,
        public readonly string $sender = 'noreply@example.com',
    ) {}

    public function send(string $to): string|false
    {
        $ch = curl_init(self::ENDPOINT);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer ' . $this->apiKey]);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode(['to' => $to, 'from' => $this->sender]));
        return curl_exec($ch);
    }
}
