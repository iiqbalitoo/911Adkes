<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/auth.php';

setCorsHeaders();
requireMethod('POST');

session_destroy();
session_start();

jsonResponse(['logged_out' => true], 200);
